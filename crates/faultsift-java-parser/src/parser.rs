use std::{error::Error, fmt};

use faultsift_file_access::{
    ByteLength, ByteOffset, ByteRange, FileAccessError, SnapshotGeneration, SnapshotState,
};
use faultsift_line_access::{
    LineAccessError, LineDescriptor, LineNumber, LineRange, PhysicalLineCursor, VisitLineError,
};

use crate::{
    ExceptionSummary, HeaderClassification, HeaderError, HeaderMetadata, JavaHeaderClassifier,
    JavaLogEvent, JavaLogEventClassification, JavaLogProfile,
};
use crate::{exception::ExceptionState, exception_line::ExceptionLine};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ParserState {
    Active,
    Exhausted,
    Failed,
    Cancelled,
}

/// Infallible synchronous control, called for every content chunk and for a
/// completed physical line that delivered no content chunks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ParserControl {
    Continue,
    Cancel,
}

/// The initial failure preserves its source. Later failed calls return `Failed`
/// without touching the cursor or invoking caller control.
#[derive(Debug)]
pub enum JavaParserError {
    LineAccess(LineAccessError),
    Header(HeaderError),
    CoordinateOverflow,
    CounterOverflow,
    InvariantViolation,
    Cancelled,
    Failed,
}

impl fmt::Display for JavaParserError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::LineAccess(error) => write!(f, "Java parser source failed: {error}"),
            Self::Header(error) => write!(f, "Java parser header failed: {error}"),
            Self::CoordinateOverflow => f.write_str("Java parser byte coordinates overflowed"),
            Self::CounterOverflow => f.write_str("Java parser counter overflowed"),
            Self::InvariantViolation => {
                f.write_str("Java parser source coordinates are inconsistent")
            }
            Self::Cancelled => f.write_str("Java parser was terminally cancelled"),
            Self::Failed => f.write_str("Java parser previously failed"),
        }
    }
}

impl Error for JavaParserError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::LineAccess(error) => Some(error),
            Self::Header(error) => Some(error),
            _ => None,
        }
    }
}

/// A complete recognized header, never borrowed bytes or a header-sized buffer.
struct PendingHeader {
    classification: JavaLogEventClassification,
    header: HeaderMetadata,
}

/// Single-pass, bounded-memory pull parser over one explicitly selected profile.
///
/// Supply a cursor starting at the beginning of its snapshot. A consumed cursor
/// is rejected when its first delivered coordinates violate that requirement.
/// Only finalized events escape; cancellation and failures discard the current
/// event and lookahead. Previously emitted coordinates remain metadata only,
/// and never authorize reading a snapshot that has since become stale.
pub struct JavaLogParser {
    cursor: PhysicalLineCursor,
    profile: JavaLogProfile,
    state: ParserState,
    lookahead: Option<PendingHeader>,
    next_line: LineNumber,
    next_byte: u64,
}

impl JavaLogParser {
    pub fn new(profile: JavaLogProfile, cursor: PhysicalLineCursor) -> Self {
        Self {
            cursor,
            profile,
            state: ParserState::Active,
            lookahead: None,
            next_line: LineNumber::new(0),
            next_byte: 0,
        }
    }

    pub const fn profile(&self) -> JavaLogProfile {
        self.profile
    }

    pub const fn generation(&self) -> SnapshotGeneration {
        self.cursor.generation()
    }

    pub const fn state(&self) -> ParserState {
        self.state
    }

    pub fn next_event(&mut self) -> Result<Option<JavaLogEvent>, JavaParserError> {
        self.next_event_with_control(|| ParserControl::Continue)
    }

    /// Pulls through the next fully classified header or EOF. Control runs
    /// before interpreting each non-empty content chunk, including chunks of
    /// rejected lines and header messages, and once per content-free line.
    /// Terminal calls never invoke control or read the source.
    pub fn next_event_with_control(
        &mut self,
        control: impl FnMut() -> ParserControl,
    ) -> Result<Option<JavaLogEvent>, JavaParserError> {
        self.next_event_with_progress(control, |_| {})
    }

    /// Like `next_event_with_control`, reporting consumed physical scan
    /// buffer ends. These include lookahead and can precede event delivery.
    pub fn next_event_with_progress(
        &mut self,
        mut control: impl FnMut() -> ParserControl,
        mut progress: impl FnMut(u64),
    ) -> Result<Option<JavaLogEvent>, JavaParserError> {
        match self.state {
            ParserState::Exhausted => return Ok(None),
            ParserState::Cancelled => return Err(JavaParserError::Cancelled),
            ParserState::Failed => return Err(JavaParserError::Failed),
            ParserState::Active => {}
        }
        let result = self.pull(&mut control, &mut progress);
        if let Err(error) = &result {
            self.lookahead = None;
            self.state = if matches!(error, JavaParserError::Cancelled) {
                ParserState::Cancelled
            } else {
                ParserState::Failed
            };
        }
        result
    }

    fn pull(
        &mut self,
        control: &mut impl FnMut() -> ParserControl,
        progress: &mut impl FnMut(u64),
    ) -> Result<Option<JavaLogEvent>, JavaParserError> {
        self.ensure_fresh()?;
        let mut current = self
            .lookahead
            .take()
            .map(|pending| event_from_line(self.profile, pending.header.header_line, Some(pending)))
            .transpose()?;
        let mut exception = ExceptionState::default();
        loop {
            let mut classifier = JavaHeaderClassifier::new(self.profile, self.generation());
            let mut exception_line = ExceptionLine::default();
            let mut delivered_content = false;
            let line = self
                .cursor
                .visit_next_line_with_progress(
                    |chunk| {
                        delivered_content = true;
                        check_control(control)?;
                        classifier.push(chunk).map_err(JavaParserError::Header)?;
                        exception_line.push(chunk.range(), chunk.bytes())
                    },
                    &mut *progress,
                )
                .map_err(|error| match error {
                    VisitLineError::Visitor(error) => error,
                    VisitLineError::LineAccess(error) => JavaParserError::LineAccess(error),
                })?;
            let Some(line) = line else {
                self.ensure_fresh()?;
                // A supplied already-exhausted cursor must not masquerade as
                // an empty file, nor may an early EOF finalize partial data.
                if self.next_byte != self.cursor.captured_length().get() {
                    return Err(JavaParserError::InvariantViolation);
                }
                self.state = ParserState::Exhausted;
                return Ok(current);
            };
            if !delivered_content {
                check_control(control)?;
            }
            self.ensure_fresh()?;
            self.check_line(line)?;
            let pending = match classifier.finish(line).map_err(JavaParserError::Header)? {
                HeaderClassification::NonHeader => None,
                HeaderClassification::Parsed(header) => Some(PendingHeader {
                    classification: JavaLogEventClassification::Parsed,
                    header,
                }),
                HeaderClassification::MalformedHeader(header) => Some(PendingHeader {
                    classification: JavaLogEventClassification::MalformedHeader,
                    header,
                }),
            };
            if pending.is_some() && current.is_some() {
                self.lookahead = pending;
                return Ok(current);
            }
            let is_content = pending.is_none();
            if let Some(event) = &mut current {
                extend_event(
                    event,
                    line.generation(),
                    line.line_number(),
                    line.physical_range(),
                )?;
            } else {
                current = Some(event_from_line(self.profile, line, pending)?);
            }
            // Header classification alone owns assembly. Exception candidates
            // from parsed/malformed header lines are deliberately discarded.
            if is_content {
                let event = current
                    .as_mut()
                    .ok_or(JavaParserError::InvariantViolation)?;
                exception.record(&mut event.exception, exception_line.finish()?, line)?;
            }
        }
    }

    fn check_line(&mut self, line: LineDescriptor) -> Result<(), JavaParserError> {
        if line.generation() != self.generation()
            || line.line_number() != self.next_line
            || line.physical_range().offset().get() != self.next_byte
        {
            return Err(JavaParserError::InvariantViolation);
        }
        self.next_line = next_line(line.line_number())?;
        self.next_byte = line.physical_range().end().get();
        Ok(())
    }

    fn ensure_fresh(&self) -> Result<(), JavaParserError> {
        if let SnapshotState::Stale(reason) = self.cursor.snapshot().state() {
            return Err(JavaParserError::LineAccess(LineAccessError::FileAccess(
                FileAccessError::StaleSnapshot { reason },
            )));
        }
        Ok(())
    }
}

fn check_control(control: &mut impl FnMut() -> ParserControl) -> Result<(), JavaParserError> {
    match control() {
        ParserControl::Continue => Ok(()),
        ParserControl::Cancel => Err(JavaParserError::Cancelled),
    }
}

pub(crate) fn next_line(line: LineNumber) -> Result<LineNumber, JavaParserError> {
    line.get()
        .checked_add(1)
        .map(LineNumber::new)
        .ok_or(JavaParserError::CounterOverflow)
}

fn line_range(start: LineNumber, end: LineNumber) -> Result<LineRange, JavaParserError> {
    LineRange::new(start, end).map_err(|_| JavaParserError::InvariantViolation)
}

pub(crate) fn byte_range(start: u64, end: u64) -> Result<ByteRange, JavaParserError> {
    let length = end
        .checked_sub(start)
        .ok_or(JavaParserError::CoordinateOverflow)?;
    ByteRange::new(ByteOffset::new(start), ByteLength::new(length))
        .map_err(|_| JavaParserError::CoordinateOverflow)
}

fn event_from_line(
    profile: JavaLogProfile,
    line: LineDescriptor,
    pending: Option<PendingHeader>,
) -> Result<JavaLogEvent, JavaParserError> {
    let (classification, header) = match pending {
        Some(pending) => (pending.classification, Some(pending.header)),
        None => (JavaLogEventClassification::Fallback, None),
    };
    Ok(JavaLogEvent {
        profile,
        generation: line.generation(),
        classification,
        line_range: line_range(line.line_number(), next_line(line.line_number())?)?,
        physical_range: line.physical_range(),
        header,
        exception: ExceptionSummary::default(),
    })
}

fn extend_event(
    event: &mut JavaLogEvent,
    generation: SnapshotGeneration,
    line: LineNumber,
    physical: ByteRange,
) -> Result<(), JavaParserError> {
    if generation != event.generation
        || line != event.line_range.end()
        || physical.offset() != event.physical_range.end()
    {
        return Err(JavaParserError::InvariantViolation);
    }
    let end_line = next_line(line)?;
    let lines = line_range(event.line_range.start(), end_line)?;
    let bytes = byte_range(event.physical_range.offset().get(), physical.end().get())?;
    if let Some(header) = &mut event.header {
        header.message.continuation_line_range =
            line_range(next_line(header.header_line.line_number())?, end_line)?;
        header.message.evidence_byte_range = byte_range(
            header.message.header_content_range.offset().get(),
            physical.end().get(),
        )?;
    }
    event.line_range = lines;
    event.physical_range = bytes;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use faultsift_file_access::{FileAccessOptions, FileSnapshot};

    fn event() -> JavaLogEvent {
        let generation = FileSnapshot::open(
            std::env::current_exe().unwrap(),
            FileAccessOptions::default(),
        )
        .unwrap()
        .generation();
        JavaLogEvent {
            profile: JavaLogProfile::SpringBootClassic,
            generation,
            classification: JavaLogEventClassification::Fallback,
            line_range: line_range(LineNumber::new(7), LineNumber::new(8)).unwrap(),
            physical_range: byte_range((1_u64 << 32) - 2, (1_u64 << 32) + 3).unwrap(),
            header: None,
            exception: ExceptionSummary::default(),
        }
    }

    #[test]
    fn event_extension_preserves_large_byte_and_line_coordinates() {
        let mut event = event();
        let generation = event.generation;
        let start = (1_u64 << 32) + 3;
        extend_event(
            &mut event,
            generation,
            LineNumber::new(8),
            byte_range(start, u64::MAX).unwrap(),
        )
        .unwrap();
        assert_eq!(event.physical_range.offset().get(), (1_u64 << 32) - 2);
        assert_eq!(event.physical_range.end().get(), u64::MAX);
        assert_eq!(event.line_range.end().get(), 9);
        event.line_range = line_range(LineNumber::new(7), LineNumber::new(u64::MAX - 1)).unwrap();
        extend_event(
            &mut event,
            generation,
            LineNumber::new(u64::MAX - 1),
            byte_range(u64::MAX, u64::MAX).unwrap(),
        )
        .unwrap();
        assert_eq!(event.line_range.end().get(), u64::MAX);
        let before = event;
        assert!(matches!(
            extend_event(
                &mut event,
                generation,
                LineNumber::new(u64::MAX),
                byte_range(u64::MAX, u64::MAX).unwrap()
            ),
            Err(JavaParserError::CounterOverflow)
        ));
        assert_eq!(event, before);
    }

    #[test]
    fn reversed_bytes_and_lines_and_discontinuous_generations_are_rejected() {
        assert!(matches!(
            byte_range(9, 8),
            Err(JavaParserError::CoordinateOverflow)
        ));
        assert!(matches!(
            next_line(LineNumber::new(u64::MAX)),
            Err(JavaParserError::CounterOverflow)
        ));
        assert!(matches!(
            line_range(LineNumber::new(9), LineNumber::new(8)),
            Err(JavaParserError::InvariantViolation)
        ));
        let mut event = event();
        let another_generation = self::event().generation;
        assert_ne!(event.generation, another_generation);
        let generation = event.generation;
        let correct_bytes = byte_range((1_u64 << 32) + 3, (1_u64 << 32) + 5).unwrap();
        let before = event;
        for (generation, line, bytes) in [
            (another_generation, 8, correct_bytes),
            (generation, 9, correct_bytes),
            (generation, 8, byte_range(0, 2).unwrap()),
        ] {
            assert!(matches!(
                extend_event(&mut event, generation, LineNumber::new(line), bytes),
                Err(JavaParserError::InvariantViolation)
            ));
            assert_eq!(event, before);
        }
    }
}

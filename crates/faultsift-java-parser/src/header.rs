use std::fmt;

use faultsift_file_access::{ByteLength, ByteOffset, ByteRange, SnapshotGeneration};
use faultsift_line_access::{LineContentChunk, LineDescriptor, LineNumber, LineRange};

use crate::{
    HeaderFieldErrors, HeaderMetadata, JavaLogProfile, LocatedParsedField, LogLevel, MessageSource,
    timestamp,
};

/// Framing damage is `NonHeader`; semantic damage preserves one located header.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HeaderClassification {
    NonHeader,
    Parsed(HeaderMetadata),
    MalformedHeader(HeaderMetadata),
}

/// Caller/source-coordinate violations, distinct from malformed field values.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HeaderError {
    CoordinateOverflow,
    InvalidChunkSequence,
    DescriptorMismatch,
    GenerationMismatch,
    Failed,
}

impl fmt::Display for HeaderError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            Self::CoordinateOverflow => "Java header coordinate overflow",
            Self::InvalidChunkSequence => "noncontiguous or inconsistent line content chunks",
            Self::DescriptorMismatch => "completed line does not match supplied content chunks",
            Self::GenerationMismatch => "completed line belongs to another snapshot generation",
            Self::Failed => "Java header classifier previously failed",
        })
    }
}

impl std::error::Error for HeaderError {}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Slot {
    Context,
    Application,
    Thread,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Stage {
    Timestamp,
    TimestampSpace,
    Level(u8),
    LevelSpace,
    OpenBracket(Slot),
    Bracket(Slot),
    BracketSpace(Slot),
    Pid,
    Separator(u8),
    LoggerColumn(u8),
    LoggerFraming(u8),
    VariableLogger(u8),
    Message,
    Rejected,
}

/// Incremental classifier for exactly one physical line in one generation.
///
/// The only text retained is a timestamp token (29 bytes) and level (5 bytes).
/// Opaque fields and messages are coordinates. `finish` consumes the classifier,
/// so a completed descriptor is required before a header can be returned.
/// Chunks must be contiguous, ordered, and exactly cover that descriptor's
/// content. Never pass partial lines or concatenate chunks into owned text.
pub struct JavaHeaderClassifier {
    profile: JavaLogProfile,
    generation: SnapshotGeneration,
    stage: Stage,
    start: Option<u64>,
    end: u64,
    failed: bool,
    timestamp_bytes: [u8; 29],
    timestamp_used: usize,
    timestamp_len: usize,
    level_bytes: [u8; 5],
    timestamp_range: Option<ByteRange>,
    level_range: Option<ByteRange>,
    context: Option<ByteRange>,
    process_id: Option<ByteRange>,
    application: Option<ByteRange>,
    thread: Option<ByteRange>,
    logger: Option<ByteRange>,
    field_start: u64,
    logger_end: u64,
    logger_padding: bool,
    message_start: u64,
    errors: HeaderFieldErrors,
}

impl JavaHeaderClassifier {
    pub fn new(profile: JavaLogProfile, generation: SnapshotGeneration) -> Self {
        Self {
            profile,
            generation,
            stage: Stage::Timestamp,
            start: None,
            end: 0,
            failed: false,
            timestamp_bytes: [0; 29],
            timestamp_used: 0,
            timestamp_len: if profile == JavaLogProfile::SpringBootModern {
                24
            } else {
                23
            },
            level_bytes: [0; 5],
            timestamp_range: None,
            level_range: None,
            context: None,
            process_id: None,
            application: None,
            thread: None,
            logger: None,
            field_start: 0,
            logger_end: 0,
            logger_padding: false,
            message_start: 0,
            errors: HeaderFieldErrors::default(),
        }
    }

    pub const fn profile(&self) -> JavaLogProfile {
        self.profile
    }

    /// Consumes only borrowed bytes from the Line Access callback. On a caller
    /// coordinate error the classifier becomes unusable, even if ignored.
    pub fn push(&mut self, chunk: LineContentChunk<'_>) -> Result<(), HeaderError> {
        self.push_bytes(chunk.range(), chunk.bytes())
    }

    fn push_bytes(&mut self, range: ByteRange, bytes: &[u8]) -> Result<(), HeaderError> {
        if self.failed {
            return Err(HeaderError::Failed);
        }
        let result = self.consume(range, bytes);
        if result.is_err() {
            self.failed = true;
        }
        result
    }

    fn consume(&mut self, range: ByteRange, bytes: &[u8]) -> Result<(), HeaderError> {
        if u64::try_from(bytes.len()).ok() != Some(range.length().get())
            || (self.start.is_some() && self.end != range.offset().get())
        {
            return Err(HeaderError::InvalidChunkSequence);
        }
        self.start.get_or_insert(range.offset().get());
        let mut position = range.offset().get();
        self.end = range.end().get();
        for &byte in bytes {
            if matches!(self.stage, Stage::Message | Stage::Rejected) {
                break;
            }
            let next = position
                .checked_add(1)
                .ok_or(HeaderError::CoordinateOverflow)?;
            self.byte(byte, position, next)?;
            position = next;
        }
        Ok(())
    }

    /// Uses the completed descriptor as the only authority for physical line
    /// and terminator coordinates. Returned MessageSource covers this header
    /// line only; extending it to an event belongs to FS-011.
    pub fn finish(self, line: LineDescriptor) -> Result<HeaderClassification, HeaderError> {
        if self.failed {
            return Err(HeaderError::Failed);
        }
        if line.generation() != self.generation {
            return Err(HeaderError::GenerationMismatch);
        }
        let content = line.content_range();
        if let Some(start) = self.start {
            if start != content.offset().get() || self.end != content.end().get() {
                return Err(HeaderError::DescriptorMismatch);
            }
        } else if content.length().get() != 0 {
            return Err(HeaderError::DescriptorMismatch);
        }
        if self.stage != Stage::Message {
            return Ok(HeaderClassification::NonHeader);
        }
        let timestamp_source = self
            .timestamp_range
            .ok_or(HeaderError::DescriptorMismatch)?;
        let level_slot = self.level_range.ok_or(HeaderError::DescriptorMismatch)?;
        let parsed_timestamp =
            timestamp::parse(&self.timestamp_bytes[..self.timestamp_len], self.profile);
        let parsed_level = parse_level(self.level_bytes, self.profile);
        let mut errors = self.errors;
        if parsed_timestamp.is_none() {
            errors.insert(HeaderFieldErrors::TIMESTAMP);
        }
        if parsed_level.is_none() {
            errors.insert(HeaderFieldErrors::LEVEL);
        }
        let level_source = match parsed_level {
            Some(LogLevel::Info | LogLevel::Warn) => {
                let start = level_slot
                    .offset()
                    .get()
                    .checked_add(u64::from(self.profile.is_spring()))
                    .ok_or(HeaderError::CoordinateOverflow)?;
                checked_range(
                    start,
                    start
                        .checked_add(4)
                        .ok_or(HeaderError::CoordinateOverflow)?,
                )?
            }
            _ => level_slot,
        };
        let next_line = checked_next_line(line.line_number())?;
        let header = HeaderMetadata {
            header_line: line,
            timestamp: LocatedParsedField {
                source: timestamp_source,
                parsed: parsed_timestamp,
            },
            level: LocatedParsedField {
                source: level_source,
                parsed: parsed_level,
            },
            context: self.context,
            process_id: self.process_id,
            application: self.application,
            thread: self.thread,
            logger: self.logger,
            message: MessageSource {
                header_content_range: checked_range(self.message_start, content.end().get())?,
                continuation_line_range: LineRange::new(next_line, next_line)
                    .map_err(|_| HeaderError::DescriptorMismatch)?,
                evidence_byte_range: checked_range(
                    self.message_start,
                    line.physical_range().end().get(),
                )?,
            },
            field_errors: errors,
        };
        Ok(if errors.is_empty() {
            HeaderClassification::Parsed(header)
        } else {
            HeaderClassification::MalformedHeader(header)
        })
    }

    fn byte(&mut self, byte: u8, position: u64, next: u64) -> Result<(), HeaderError> {
        match self.stage {
            Stage::Timestamp => {
                let index = self.timestamp_used;
                if timestamp::punctuation(self.profile, index)
                    .is_some_and(|expected| byte != expected)
                {
                    self.stage = Stage::Rejected;
                    return Ok(());
                }
                if self.profile == JavaLogProfile::SpringBootModern && index == 23 {
                    match byte {
                        b'Z' => {}
                        b'+' | b'-' => self.timestamp_len = 29,
                        _ => {
                            self.stage = Stage::Rejected;
                            return Ok(());
                        }
                    }
                }
                self.timestamp_bytes[index] = byte;
                self.timestamp_used += 1;
                if self.timestamp_used == self.timestamp_len {
                    self.timestamp_range = Some(checked_range(
                        self.start.ok_or(HeaderError::DescriptorMismatch)?,
                        next,
                    )?);
                    self.stage = Stage::TimestampSpace;
                }
            }
            Stage::TimestampSpace => {
                self.expect(
                    byte,
                    b' ',
                    if self.profile.is_spring() {
                        Stage::Level(0)
                    } else {
                        Stage::OpenBracket(Slot::Thread)
                    },
                );
                self.field_start = next;
            }
            Stage::Level(index) => {
                self.level_bytes[usize::from(index)] = byte;
                if index == 4 {
                    self.level_range = Some(checked_range(self.field_start, next)?);
                    self.stage = Stage::LevelSpace;
                } else {
                    self.stage = Stage::Level(index + 1);
                }
            }
            Stage::LevelSpace => {
                let next_stage = match self.profile {
                    JavaLogProfile::SpringBootModern => Stage::OpenBracket(Slot::Context),
                    JavaLogProfile::SpringBootClassic => Stage::Pid,
                    _ => Stage::VariableLogger(0),
                };
                self.expect(byte, b' ', next_stage);
                self.field_start = next;
            }
            Stage::OpenBracket(slot) => {
                self.expect(byte, b'[', Stage::Bracket(slot));
                self.field_start = next;
            }
            Stage::Bracket(slot) => {
                if byte == b']' {
                    let source = Some(checked_range(self.field_start, position)?);
                    match slot {
                        Slot::Context => self.context = source,
                        Slot::Application => self.application = source,
                        Slot::Thread => self.thread = source,
                    }
                    self.stage = Stage::BracketSpace(slot);
                }
            }
            Stage::BracketSpace(slot) => {
                let next_stage = match slot {
                    Slot::Context => Stage::Pid,
                    Slot::Application => Stage::OpenBracket(Slot::Thread),
                    Slot::Thread if self.profile.is_spring() => Stage::LoggerColumn(0),
                    Slot::Thread => Stage::Level(0),
                };
                self.expect(byte, b' ', next_stage);
                self.field_start = next;
                self.logger_end = next;
            }
            Stage::Pid => {
                if byte == b' ' {
                    if position == self.field_start {
                        self.stage = Stage::Rejected;
                    } else {
                        self.process_id = Some(checked_range(self.field_start, position)?);
                        self.stage = Stage::Separator(0);
                    }
                } else if !byte.is_ascii_digit() {
                    self.errors.insert(HeaderFieldErrors::PROCESS_ID);
                }
            }
            Stage::Separator(index) => {
                let next_stage = if index == 3 {
                    Stage::OpenBracket(if self.profile == JavaLogProfile::SpringBootModern {
                        Slot::Application
                    } else {
                        Slot::Thread
                    })
                } else {
                    Stage::Separator(index + 1)
                };
                self.expect(byte, b"--- "[usize::from(index)], next_stage);
            }
            Stage::LoggerColumn(index) => {
                if byte == b' ' {
                    self.logger_padding = true;
                } else {
                    // Printable ASCII tokens only; tabs, controls, ANSI, and
                    // non-ASCII bytes are semantic failures, never stripped.
                    if self.logger_padding || !byte.is_ascii_graphic() {
                        self.errors.insert(HeaderFieldErrors::LOGGER);
                    }
                    self.logger_end = next;
                }
                if index == 39 {
                    if self.logger_end == self.field_start {
                        self.errors.insert(HeaderFieldErrors::LOGGER);
                    }
                    self.logger = Some(checked_range(self.field_start, self.logger_end)?);
                    self.stage = Stage::LoggerFraming(0);
                } else {
                    self.stage = Stage::LoggerColumn(index + 1);
                }
            }
            Stage::LoggerFraming(index) => {
                let next_stage = if index == 2 {
                    Stage::Message
                } else {
                    Stage::LoggerFraming(index + 1)
                };
                self.expect(byte, b" : "[usize::from(index)], next_stage);
                self.message_start = next;
            }
            Stage::VariableLogger(matched) => {
                // First exact delimiter, no backtracking or retained logger text.
                // A second delimiter after this one is ordinary message evidence.
                let matched = match (matched, byte) {
                    (0 | 1, b' ') => 1,
                    (1, b'-') => 2,
                    (2, b' ') => 3,
                    _ => 0,
                };
                if matched == 3 {
                    let end = position
                        .checked_sub(2)
                        .ok_or(HeaderError::CoordinateOverflow)?;
                    if end == self.field_start {
                        self.errors.insert(HeaderFieldErrors::LOGGER);
                    }
                    self.logger = Some(checked_range(self.field_start, end)?);
                    self.message_start = next;
                    self.stage = Stage::Message;
                } else {
                    self.stage = Stage::VariableLogger(matched);
                }
            }
            Stage::Message | Stage::Rejected => {}
        }
        Ok(())
    }

    fn expect(&mut self, byte: u8, expected: u8, next: Stage) {
        self.stage = if byte == expected {
            next
        } else {
            Stage::Rejected
        };
    }
}

fn parse_level(bytes: [u8; 5], profile: JavaLogProfile) -> Option<LogLevel> {
    match &bytes {
        b"TRACE" => Some(LogLevel::Trace),
        b"DEBUG" => Some(LogLevel::Debug),
        b"ERROR" => Some(LogLevel::Error),
        b" INFO" if profile.is_spring() => Some(LogLevel::Info),
        b" WARN" if profile.is_spring() => Some(LogLevel::Warn),
        b"INFO " if !profile.is_spring() => Some(LogLevel::Info),
        b"WARN " if !profile.is_spring() => Some(LogLevel::Warn),
        b"FATAL" if profile == JavaLogProfile::Log4j2DateThreadLevelLogger => Some(LogLevel::Fatal),
        _ => None,
    }
}

fn checked_range(start: u64, end: u64) -> Result<ByteRange, HeaderError> {
    let length = end
        .checked_sub(start)
        .ok_or(HeaderError::CoordinateOverflow)?;
    ByteRange::new(ByteOffset::new(start), ByteLength::new(length))
        .map_err(|_| HeaderError::CoordinateOverflow)
}

fn checked_next_line(line: LineNumber) -> Result<LineNumber, HeaderError> {
    line.get()
        .checked_add(1)
        .map(LineNumber::new)
        .ok_or(HeaderError::CoordinateOverflow)
}

#[cfg(test)]
mod tests {
    use super::*;
    use faultsift_file_access::{FileAccessOptions, FileSnapshot};
    use std::sync::Arc;

    fn classifier() -> JavaHeaderClassifier {
        let snapshot = Arc::new(
            FileSnapshot::open(
                std::env::current_exe().unwrap(),
                FileAccessOptions::default(),
            )
            .unwrap(),
        );
        JavaHeaderClassifier::new(
            JavaLogProfile::LogbackDateThreadLevelLogger,
            snapshot.generation(),
        )
    }

    #[test]
    fn coordinates_cross_four_gib_without_large_allocation() {
        let mut header = classifier();
        let start = (1_u64 << 32) - 10;
        let bytes = b"2026-09-03 10:15:20,123 [] INFO  example - message";
        for (index, byte) in bytes.iter().enumerate() {
            let position = start + index as u64;
            header
                .push_bytes(
                    checked_range(position, position + 1).unwrap(),
                    std::slice::from_ref(byte),
                )
                .unwrap();
        }
        assert_eq!(header.stage, Stage::Message);
        assert_eq!(
            header.timestamp_range.unwrap(),
            checked_range(start, start + 23).unwrap()
        );
        assert_eq!(
            header.logger.unwrap(),
            checked_range(start + 33, start + 40).unwrap()
        );
        assert_eq!(header.message_start, start + 43);
        assert_eq!(
            checked_range(u64::MAX, 0),
            Err(HeaderError::CoordinateOverflow)
        );
        assert_eq!(
            checked_next_line(LineNumber::new(u64::MAX)),
            Err(HeaderError::CoordinateOverflow)
        );
    }

    #[test]
    fn invalid_chunk_contract_is_terminal() {
        let mut header = classifier();
        header
            .push_bytes(checked_range(10, 11).unwrap(), b"2")
            .unwrap();
        assert_eq!(
            header.push_bytes(checked_range(12, 13).unwrap(), b"0"),
            Err(HeaderError::InvalidChunkSequence)
        );
        assert_eq!(
            header.push_bytes(checked_range(11, 12).unwrap(), b"0"),
            Err(HeaderError::Failed)
        );
        let mut header = classifier();
        assert_eq!(
            header.push_bytes(checked_range(0, 2).unwrap(), b"2"),
            Err(HeaderError::InvalidChunkSequence)
        );
    }
}

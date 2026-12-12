//! Fixed ownership state for one already assembled event. No nesting stack.
use faultsift_line_access::{LineDescriptor, LineRange};

use crate::exception_line::{Evidence, MalformedKind, ThrowableKind};
use crate::parser::{byte_range, next_line};
use crate::{ExceptionStatus, ExceptionSummary, JavaParserError};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
enum Phase {
    #[default]
    NoBlock,
    Primary,
    PrimaryCause,
    SuppressedOrNested,
    Closed,
}

#[derive(Default)]
pub(crate) struct ExceptionState {
    block: Phase,
    // Subsequent blocks never own coordinates or primary-block counters.
    additional_active: bool,
}

impl ExceptionState {
    pub(crate) fn record(
        &mut self,
        summary: &mut ExceptionSummary,
        evidence: Evidence,
        line: LineDescriptor,
    ) -> Result<(), JavaParserError> {
        if let Evidence::Throwable {
            kind: ThrowableKind::Primary | ThrowableKind::ThreadPrimary,
            class,
            message,
        } = evidence
        {
            if summary.primary_class.is_some() {
                increment(&mut summary.additional_exception_block_count)?;
                summary.flags.additional_blocks = true;
                self.additional_active = true;
                self.block = Phase::Closed;
                return Ok(());
            }
            summary.primary_class = Some(class);
            summary.primary_message = message;
            summary.primary_block_lines = Some(
                LineRange::new(line.line_number(), next_line(line.line_number())?)
                    .map_err(|_| JavaParserError::InvariantViolation)?,
            );
            summary.primary_block_bytes = Some(line.physical_range());
            if summary.status != ExceptionStatus::Partial {
                summary.status = ExceptionStatus::Recognized;
            }
            self.block = Phase::Primary;
            return Ok(());
        }
        if evidence == Evidence::Ordinary {
            self.additional_active = false;
            if self.block != Phase::NoBlock {
                self.block = Phase::Closed;
            }
            return Ok(());
        }
        if self.additional_active {
            return Ok(());
        }
        let active = matches!(
            self.block,
            Phase::Primary | Phase::PrimaryCause | Phase::SuppressedOrNested
        );
        if !active {
            summary.status = ExceptionStatus::Partial;
            if matches!(evidence, Evidence::Malformed(_)) {
                summary.flags.malformed_syntax = true;
            } else {
                summary.flags.isolated_syntax = true;
            }
            return Ok(());
        }
        let lines = summary
            .primary_block_lines
            .ok_or(JavaParserError::InvariantViolation)?;
        let bytes = summary
            .primary_block_bytes
            .ok_or(JavaParserError::InvariantViolation)?;
        summary.primary_block_lines = Some(
            LineRange::new(lines.start(), next_line(line.line_number())?)
                .map_err(|_| JavaParserError::InvariantViolation)?,
        );
        summary.primary_block_bytes = Some(byte_range(
            bytes.offset().get(),
            line.physical_range().end().get(),
        )?);
        match evidence {
            Evidence::Throwable {
                kind: ThrowableKind::Cause,
                class,
                message,
            } => {
                increment(&mut summary.primary_cause_count)?;
                summary.deepest_primary_cause_class = Some(class);
                summary.deepest_primary_cause_message = message;
                summary.deepest_primary_cause_first_frame = None;
                self.block = Phase::PrimaryCause;
            }
            Evidence::Throwable {
                kind: ThrowableKind::Suppressed,
                ..
            } => {
                increment(&mut summary.suppressed_section_count)?;
                self.block = Phase::SuppressedOrNested;
            }
            Evidence::Throwable {
                kind: ThrowableKind::NestedCause,
                ..
            } => self.block = Phase::SuppressedOrNested,
            Evidence::Frame => {
                increment(&mut summary.recognized_frame_count)?;
                match self.block {
                    Phase::Primary => {
                        summary
                            .primary_first_frame
                            .get_or_insert(line.content_range());
                    }
                    Phase::PrimaryCause => {
                        summary
                            .deepest_primary_cause_first_frame
                            .get_or_insert(line.content_range());
                    }
                    _ => {}
                }
            }
            Evidence::Omission => increment(&mut summary.omission_marker_count)?,
            Evidence::Malformed(kind) => {
                summary.status = ExceptionStatus::Partial;
                summary.flags.malformed_syntax = true;
                // Only throwable syntax can introduce a new frame owner.
                if kind == MalformedKind::Throwable {
                    self.block = Phase::SuppressedOrNested;
                }
            }
            _ => return Err(JavaParserError::InvariantViolation),
        }
        Ok(())
    }
}

fn increment(counter: &mut u64) -> Result<(), JavaParserError> {
    *counter = counter
        .checked_add(1)
        .ok_or(JavaParserError::CounterOverflow)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counters_fail_without_wrapping() {
        let mut counter = u64::MAX - 1;
        increment(&mut counter).unwrap();
        assert_eq!(counter, u64::MAX);
        assert!(matches!(
            increment(&mut counter),
            Err(JavaParserError::CounterOverflow)
        ));
        assert_eq!(counter, u64::MAX);
    }
}

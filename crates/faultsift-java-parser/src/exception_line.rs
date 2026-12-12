//! One physical line, interpreted incrementally without retaining its text.
use faultsift_file_access::ByteRange;

use crate::{JavaParserError, parser::byte_range};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ThrowableKind {
    Primary,
    ThreadPrimary,
    Cause,
    NestedCause,
    Suppressed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MalformedKind {
    FrameOrOmission,
    Throwable,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Evidence {
    Ordinary,
    Malformed(MalformedKind),
    Throwable {
        kind: ThrowableKind,
        class: ByteRange,
        message: Option<ByteRange>,
    },
    Frame,
    Omission,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum After {
    Frame,
    Cause,
    NestedCause,
    Suppressed,
    Omission,
    Thread,
}

impl After {
    fn malformed_kind(self) -> MalformedKind {
        match self {
            Self::Frame | Self::Omission => MalformedKind::FrameOrOmission,
            _ => MalformedKind::Throwable,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
enum Stage {
    #[default]
    Start,
    Indent,
    Class(ThrowableKind),
    ColonSpace(ThrowableKind),
    Message(ThrowableKind),
    Prefix(&'static [u8], usize, After),
    Space(After),
    ThreadQuote,
    Thread,
    ThreadSpace,
    ClassStart(ThrowableKind),
    OmissionStart,
    OmissionDigits(u64),
    OmissionSuffix(usize),
    OmissionDone,
    Frame,
    Ordinary,
    Malformed(MalformedKind),
}

#[derive(Default)]
pub(crate) struct ExceptionLine {
    stage: Stage,
    class_start: u64,
    class_end: u64,
    message_start: u64,
    end: u64,
    // Only disambiguates the two reserved primary prefixes. Longer class
    // tokens keep coordinates only; this never grows with the token length.
    word: [u8; 9],
    word_used: usize,
}

impl ExceptionLine {
    pub(crate) fn push(&mut self, range: ByteRange, bytes: &[u8]) -> Result<(), JavaParserError> {
        self.end = range.end().get();
        let mut position = range.offset().get();
        for &byte in bytes {
            if matches!(
                self.stage,
                Stage::Message(_) | Stage::Frame | Stage::Ordinary | Stage::Malformed(_)
            ) {
                break;
            }
            let next = position
                .checked_add(1)
                .ok_or(JavaParserError::CoordinateOverflow)?;
            self.byte(byte, position, next);
            position = next;
        }
        Ok(())
    }

    pub(crate) fn finish(self) -> Result<Evidence, JavaParserError> {
        Ok(match self.stage {
            Stage::Class(kind) | Stage::Message(kind) => Evidence::Throwable {
                kind,
                class: byte_range(self.class_start, self.class_end)?,
                message: if matches!(self.stage, Stage::Message(_)) {
                    Some(byte_range(self.message_start, self.end)?)
                } else {
                    None
                },
            },
            Stage::Frame => Evidence::Frame,
            Stage::OmissionDone => Evidence::Omission,
            Stage::Malformed(kind) => Evidence::Malformed(kind),
            Stage::Space(after) => Evidence::Malformed(after.malformed_kind()),
            Stage::ThreadQuote | Stage::Thread | Stage::ThreadSpace | Stage::ClassStart(_) => {
                Evidence::Malformed(MalformedKind::Throwable)
            }
            Stage::OmissionStart | Stage::OmissionDigits(_) | Stage::OmissionSuffix(_) => {
                Evidence::Malformed(MalformedKind::FrameOrOmission)
            }
            Stage::ColonSpace(kind) => invalid(kind),
            _ => Evidence::Ordinary,
        })
    }

    fn byte(&mut self, byte: u8, position: u64, next: u64) {
        match self.stage {
            Stage::Start if matches!(byte, b' ' | b'\t') => self.stage = Stage::Indent,
            Stage::Start => self.start_class(ThrowableKind::Primary, byte, position, next),
            Stage::Indent => match byte {
                b' ' | b'\t' => {}
                b'a' => self.prefix(b"at", 1, After::Frame),
                b'C' => self.prefix(b"Caused by:", 1, After::NestedCause),
                b'S' => self.prefix(b"Suppressed:", 1, After::Suppressed),
                b'.' => self.prefix(b"...", 1, After::Omission),
                _ => self.stage = Stage::Ordinary,
            },
            Stage::Class(kind) => {
                if class_byte(byte) {
                    if self.word_used < self.word.len() {
                        self.word[self.word_used] = byte;
                        self.word_used += 1;
                    }
                    self.class_end = next;
                } else if byte == b':' {
                    self.stage = Stage::ColonSpace(kind);
                } else if byte == b' ' && kind == ThrowableKind::Primary && self.is_word(b"Caused")
                {
                    self.prefix(b"by:", 0, After::Cause);
                } else if byte == b' '
                    && kind == ThrowableKind::Primary
                    && self.is_word(b"Exception")
                {
                    self.prefix(b"in thread", 0, After::Thread);
                } else {
                    self.stage = invalid_stage(kind);
                }
            }
            Stage::ColonSpace(kind) => {
                self.stage = if byte == b' ' {
                    Stage::Message(kind)
                } else {
                    invalid_stage(kind)
                };
                self.message_start = next;
            }
            Stage::Prefix(literal, index, after) => {
                if byte == literal[index] {
                    if index + 1 == literal.len() {
                        self.stage = Stage::Space(after);
                    } else {
                        self.prefix(literal, index + 1, after);
                    }
                } else {
                    self.stage = Stage::Ordinary;
                }
            }
            Stage::Space(after) => {
                self.stage = if matches!(after, After::Frame | After::Thread)
                    && (byte.is_ascii_alphanumeric()
                        || matches!(byte, b'_' | b'$')
                        || !byte.is_ascii())
                {
                    // "attempting" and "in threadpool" are ordinary words.
                    Stage::Ordinary
                } else if byte != b' ' {
                    Stage::Malformed(after.malformed_kind())
                } else {
                    match after {
                        After::Frame => Stage::Frame,
                        After::Cause => Stage::ClassStart(ThrowableKind::Cause),
                        After::NestedCause => Stage::ClassStart(ThrowableKind::NestedCause),
                        After::Suppressed => Stage::ClassStart(ThrowableKind::Suppressed),
                        After::Omission => Stage::OmissionStart,
                        After::Thread => Stage::ThreadQuote,
                    }
                };
            }
            Stage::ThreadQuote => {
                self.stage = if byte == b'"' {
                    Stage::Thread
                } else {
                    Stage::Malformed(MalformedKind::Throwable)
                }
            }
            Stage::Thread => {
                if byte == b'"' {
                    self.stage = Stage::ThreadSpace;
                }
            }
            Stage::ThreadSpace => {
                self.stage = if byte == b' ' {
                    Stage::ClassStart(ThrowableKind::ThreadPrimary)
                } else {
                    Stage::Malformed(MalformedKind::Throwable)
                }
            }
            Stage::ClassStart(kind) => self.start_class(kind, byte, position, next),
            Stage::OmissionStart => {
                self.stage = if byte.is_ascii_digit() {
                    Stage::OmissionDigits(u64::from(byte - b'0'))
                } else {
                    Stage::Malformed(MalformedKind::FrameOrOmission)
                };
            }
            Stage::OmissionDigits(value) => {
                self.stage = if byte.is_ascii_digit() {
                    match value
                        .checked_mul(10)
                        .and_then(|v| v.checked_add(u64::from(byte - b'0')))
                    {
                        Some(value) => Stage::OmissionDigits(value),
                        None => Stage::Malformed(MalformedKind::FrameOrOmission),
                    }
                } else if byte == b' ' {
                    Stage::OmissionSuffix(0)
                } else {
                    Stage::Malformed(MalformedKind::FrameOrOmission)
                };
            }
            Stage::OmissionSuffix(index) => {
                self.stage = if byte != b"more"[index] {
                    Stage::Malformed(MalformedKind::FrameOrOmission)
                } else if index == 3 {
                    Stage::OmissionDone
                } else {
                    Stage::OmissionSuffix(index + 1)
                };
            }
            Stage::OmissionDone => self.stage = Stage::Malformed(MalformedKind::FrameOrOmission),
            Stage::Message(_) | Stage::Frame | Stage::Ordinary | Stage::Malformed(_) => {}
        }
    }

    fn start_class(&mut self, kind: ThrowableKind, byte: u8, position: u64, next: u64) {
        self.class_start = position;
        self.class_end = next;
        self.word = [0; 9];
        self.word[0] = byte;
        self.word_used = 1;
        self.stage = if class_byte(byte) {
            Stage::Class(kind)
        } else {
            invalid_stage(kind)
        };
    }

    fn prefix(&mut self, literal: &'static [u8], index: usize, after: After) {
        self.stage = Stage::Prefix(literal, index, after);
    }

    fn is_word(&self, word: &[u8]) -> bool {
        self.class_end.checked_sub(self.class_start) == Some(word.len() as u64)
            && &self.word[..self.word_used] == word
    }
}

fn class_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$' | b'.')
}

fn invalid_stage(kind: ThrowableKind) -> Stage {
    if kind == ThrowableKind::Primary {
        Stage::Ordinary
    } else {
        Stage::Malformed(MalformedKind::Throwable)
    }
}

fn invalid(kind: ThrowableKind) -> Evidence {
    if kind == ThrowableKind::Primary {
        Evidence::Ordinary
    } else {
        Evidence::Malformed(MalformedKind::Throwable)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coordinates_cross_four_gib_and_reach_u64_limit() {
        for start in [(1_u64 << 32) - 3, u64::MAX - 8] {
            let mut line = ExceptionLine::default();
            let bytes = b"Type: \xff\0";
            for (index, byte) in bytes.iter().enumerate() {
                let position = start + index as u64;
                line.push(
                    byte_range(position, position + 1).unwrap(),
                    std::slice::from_ref(byte),
                )
                .unwrap();
            }
            assert_eq!(
                line.finish().unwrap(),
                Evidence::Throwable {
                    kind: ThrowableKind::Primary,
                    class: byte_range(start, start + 4).unwrap(),
                    message: Some(byte_range(start + 6, start + 8).unwrap()),
                }
            );
        }
        assert!(matches!(
            byte_range(u64::MAX, 0),
            Err(JavaParserError::CoordinateOverflow)
        ));
    }
}

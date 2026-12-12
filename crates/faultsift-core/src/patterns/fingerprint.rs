use super::{MessagePieces, PatternError, PatternSource, Piece, Result};
use faultsift_file_access::{ByteRange, SnapshotGeneration};
use faultsift_java_parser::{ExceptionStatus, JavaLogEvent};
use sha2::{Digest, Sha256};

/// Source coordinates of the five identity fields, suitable for representative replay.
#[derive(Clone, Copy, Debug)]
pub struct PatternKey {
    generation: SnapshotGeneration,
    logger: Option<ByteRange>,
    message: Option<ByteRange>,
    evidence: ExceptionStatus,
    primary: Option<ByteRange>,
    cause: Option<ByteRange>,
}

impl PatternKey {
    /// Original logger and header message ranges in the representative's snapshot.
    pub fn preview_fields(self) -> (Option<ByteRange>, Option<ByteRange>) {
        (self.logger, self.message)
    }
    /// Recognition status and original class ranges for the primary exception and its
    /// deepest primary cause. Partial evidence retains all known class ranges.
    pub fn exception_fields(self) -> (ExceptionStatus, Option<ByteRange>, Option<ByteRange>) {
        (self.evidence, self.primary, self.cause)
    }
    pub fn from_event(event: &JavaLogEvent) -> Self {
        let evidence = event.exception.status;
        Self {
            generation: event.generation,
            logger: event.header.and_then(|h| h.logger),
            message: event.header.map(|h| h.message.header_content_range),
            evidence,
            primary: event.exception.primary_class,
            cause: event.exception.deepest_primary_cause_class,
        }
    }
    fn field(self, tag: u8) -> Option<ByteRange> {
        match tag {
            1 => self.logger,
            2 => self.message,
            4 => self.primary,
            5 => self.cause,
            _ => None,
        }
    }
}
/// SHA-256 of the FSPT v1 stream. Equality is a candidate for exact verification.
pub type Fingerprint = [u8; 32];

enum Phase {
    Prefix,
    Field(u8),
    Message,
    EndField(u8),
    Done,
}

enum Segment {
    Inline {
        bytes: [u8; 5],
        start: usize,
        end: usize,
    },
    Literal {
        next: u64,
        end: u64,
    },
}
impl Segment {
    fn inline(bytes: &[u8]) -> Self {
        let mut storage = [0; 5];
        storage[..bytes.len()].copy_from_slice(bytes);
        Self::Inline {
            bytes: storage,
            start: 0,
            end: bytes.len(),
        }
    }
    fn literal(r: ByteRange) -> Self {
        Self::Literal {
            next: r.offset().get(),
            end: r.end().get(),
        }
    }
}

// Source ranges and wire framing advance independently of source window boundaries.
struct Encoder {
    key: PatternKey,
    phase: Phase,
    message: Option<MessagePieces>,
    segment: Segment,
    after_header: Option<ByteRange>,
    escaped_zero: bool,
}
impl Encoder {
    fn new(key: PatternKey, src: &PatternSource<'_>) -> Result<Self> {
        src.check()?;
        if src.generation() != key.generation {
            return Err(PatternError::WrongGeneration);
        }
        for r in [key.logger, key.message, key.primary, key.cause]
            .into_iter()
            .flatten()
        {
            src.validate(key.generation, r)?;
        }
        Ok(Self {
            key,
            phase: Phase::Prefix,
            message: key.message.map(|r| MessagePieces::new(key.generation, r)),
            segment: Segment::inline(&[]),
            after_header: None,
            escaped_zero: false,
        })
    }
    fn advance(&mut self, src: &mut PatternSource<'_>) -> Result<bool> {
        if let Some(r) = self.after_header.take() {
            self.segment = Segment::literal(r);
            return Ok(true);
        }
        loop {
            self.segment = match self.phase {
                Phase::Prefix => {
                    self.phase = Phase::Field(1);
                    Segment::inline(b"FSPT\x01")
                }
                Phase::Field(3) => {
                    self.phase = Phase::Field(4);
                    Segment::inline(&[
                        3,
                        match self.key.evidence {
                            ExceptionStatus::None => 0,
                            ExceptionStatus::Recognized => 1,
                            ExceptionStatus::Partial => 2,
                        },
                    ])
                }
                Phase::Field(6) | Phase::Done => {
                    self.phase = Phase::Done;
                    return Ok(false);
                }
                Phase::Field(tag) => {
                    let r = self.key.field(tag);
                    self.phase = match (tag, r) {
                        (2, Some(_)) => Phase::Message,
                        (_, Some(r)) => {
                            self.after_header = Some(r);
                            Phase::EndField(tag)
                        }
                        (_, None) => Phase::Field(tag + 1),
                    };
                    Segment::inline(&[tag, u8::from(r.is_some())])
                }
                Phase::Message => match self
                    .message
                    .as_mut()
                    .ok_or(PatternError::InvalidRange)?
                    .next_piece(src)?
                {
                    Some(Piece::Literal(r)) => Segment::literal(r),
                    Some(Piece::Placeholder(k, _)) => Segment::inline(&[0, 1, k as u8]),
                    None => {
                        self.phase = Phase::EndField(2);
                        continue;
                    }
                },
                Phase::EndField(tag) => {
                    self.phase = Phase::Field(tag + 1);
                    Segment::inline(&[0, 0])
                }
            };
            return Ok(true);
        }
    }
    fn fill(&mut self, src: &mut PatternSource<'_>, out: &mut [u8]) -> Result<usize> {
        src.check()?;
        let mut n = 0;
        while n < out.len() {
            let b = if std::mem::take(&mut self.escaped_zero) {
                0xff
            } else {
                match &mut self.segment {
                    Segment::Inline { bytes, start, end } if *start < *end => {
                        let b = bytes[*start];
                        *start += 1;
                        b
                    }
                    Segment::Literal { next, end } if *next < *end => {
                        let b = src.byte(*next)?;
                        *next += 1;
                        self.escaped_zero = b == 0;
                        b
                    }
                    _ => {
                        if !self.advance(src)? {
                            break;
                        }
                        continue;
                    }
                }
            };
            out[n] = b;
            n += 1;
        }
        Ok(n)
    }
}

pub fn fingerprint(key: PatternKey, source: &mut PatternSource<'_>) -> Result<Fingerprint> {
    let mut encoder = Encoder::new(key, source)?;
    let mut hash = Sha256::new();
    let mut block = [0; 4096];
    loop {
        let n = encoder.fill(source, &mut block)?;
        if n == 0 {
            break;
        }
        hash.update(&block[..n]);
    }
    source.check()?;
    Ok(hash.finalize().into())
}

/// Compare both complete canonical streams on the same snapshot. A failed read
/// at either coordinate propagates even after an earlier byte differed.
/// Each side retains its own reusable read window so distant events cannot
/// evict each other's bytes on every canonical block.
pub fn same_pattern(
    a: PatternKey,
    b: PatternKey,
    source: &mut PatternSource<'_>,
    representative: &mut PatternSource<'_>,
) -> Result<bool> {
    if a.generation != b.generation {
        return Err(PatternError::WrongGeneration);
    }
    let mut left = Encoder::new(a, source)?;
    let mut right = Encoder::new(b, representative)?;
    let mut lb = [0; 4096];
    let mut rb = [0; 4096];
    let mut equal = true;
    loop {
        let n = left.fill(source, &mut lb)?;
        let m = right.fill(representative, &mut rb)?;
        equal &= lb[..n] == rb[..m];
        if n == 0 && m == 0 {
            break;
        }
    }
    source.check()?;
    representative.check()?;
    Ok(equal)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::patterns::{fixture, range};

    #[test]
    fn distant_literal_fields_require_one_windowed_pass_each() {
        const LEN: usize = 128 * 1024;
        let file = fixture::Fixture::bytes(&vec![b'x'; 4 * LEN]);
        let snap = file.snapshot();
        let key = |offset| PatternKey {
            generation: snap.generation(),
            logger: Some(range(offset, offset + LEN as u64).unwrap()),
            message: None,
            evidence: ExceptionStatus::None,
            primary: None,
            cause: None,
        };
        let chunk = (LEN / 2).try_into().unwrap();
        let mut left = PatternSource::new(&snap, chunk, &|| false).unwrap();
        let mut right = PatternSource::new(&snap, chunk, &|| false).unwrap();
        assert!(same_pattern(key(0), key((2 * LEN) as u64), &mut left, &mut right).unwrap());
        assert_eq!(
            (left.bytes_read, right.bytes_read),
            (LEN as u64, LEN as u64)
        );
    }
}

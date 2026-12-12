//! Versioned pattern analysis (ADR-0006).
mod aggregate;
pub(crate) use aggregate::{scan_groups, validate_build};
mod fingerprint;
#[cfg(test)]
#[path = "../../tests/support/mod.rs"]
mod fixture;
mod grammar;
mod normalize;
pub use aggregate::{
    AggregateCounts, AggregateOptions, BudgetFailure, BudgetResource, PatternBudget, PatternGroup,
    PatternSample, PatternSet, aggregate,
};
use faultsift_file_access::{
    ByteLength, ByteOffset, ByteRange, FileAccessError, FileSnapshot, SnapshotGeneration,
    SnapshotState,
};
pub use fingerprint::{Fingerprint, PatternKey, fingerprint, same_pattern};
pub use normalize::{MessagePieces, Piece, Placeholder};
use std::fmt;
use std::num::NonZeroUsize;

#[derive(Debug)]
pub enum PatternError {
    Source(FileAccessError),
    WrongGeneration,
    InvalidRange,
    Cancelled,
    Overflow,
    Allocation,
    Parser(faultsift_java_parser::JavaParserError),
    BudgetExceeded(BudgetFailure),
}
impl fmt::Display for PatternError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "pattern analysis failed: {self:?}")
    }
}
impl std::error::Error for PatternError {}
impl From<FileAccessError> for PatternError {
    fn from(e: FileAccessError) -> Self {
        Self::Source(e)
    }
}
type Result<T> = std::result::Result<T, PatternError>;

pub(super) fn range(a: u64, b: u64) -> Result<ByteRange> {
    ByteRange::new(
        ByteOffset::new(a),
        ByteLength::new(b.checked_sub(a).ok_or(PatternError::InvalidRange)?),
    )
    .map_err(Into::into)
}

/// Reusable bounded positioned-read window. Pass one physical field range at a time.
pub struct PatternSource<'a> {
    snapshot: &'a FileSnapshot,
    cancel: &'a dyn Fn() -> bool,
    buf: Vec<u8>,
    start: u64,
    used: usize,
    #[cfg(test)]
    bytes_read: u64,
}
impl<'a> PatternSource<'a> {
    pub fn new(
        snapshot: &'a FileSnapshot,
        chunk: NonZeroUsize,
        cancel: &'a dyn Fn() -> bool,
    ) -> Result<Self> {
        let mut buf = Vec::new();
        buf.try_reserve_exact(chunk.get())
            .map_err(|_| PatternError::Allocation)?;
        buf.resize(chunk.get(), 0);
        Ok(Self {
            snapshot,
            cancel,
            buf,
            start: 0,
            used: 0,
            #[cfg(test)]
            bytes_read: 0,
        })
    }
    pub fn generation(&self) -> SnapshotGeneration {
        self.snapshot.generation()
    }
    pub fn check(&self) -> Result<()> {
        if (self.cancel)() {
            return Err(PatternError::Cancelled);
        }
        if let SnapshotState::Stale(reason) = self.snapshot.state() {
            return Err(FileAccessError::StaleSnapshot { reason }.into());
        }
        Ok(())
    }
    fn validate(&self, generation: SnapshotGeneration, r: ByteRange) -> Result<()> {
        self.check()?;
        if self.generation() != generation {
            return Err(PatternError::WrongGeneration);
        }
        if r.end().get() > self.snapshot.len().get() {
            return Err(PatternError::InvalidRange);
        }
        Ok(())
    }
    fn byte(&mut self, p: u64) -> Result<u8> {
        if let Some(i) = p.checked_sub(self.start).filter(|&i| i < self.used as u64) {
            return Ok(self.buf[i as usize]);
        }
        self.check()?;
        let size = (self
            .snapshot
            .len()
            .get()
            .checked_sub(p)
            .ok_or(PatternError::InvalidRange)?)
        .min(self.buf.len() as u64) as usize;
        if size == 0 {
            return Err(PatternError::InvalidRange);
        }
        self.used = self
            .snapshot
            .read_at(ByteOffset::new(p), &mut self.buf[..size])?;
        self.start = p;
        #[cfg(test)]
        {
            self.bytes_read += self.used as u64;
        }
        if self.used == 0 {
            return Err(PatternError::InvalidRange);
        }
        Ok(self.buf[0])
    }
    fn matches(&mut self, p: u64, end: u64, word: &[u8]) -> Result<bool> {
        if end - p < word.len() as u64 {
            return Ok(false);
        }
        for (i, &b) in word.iter().enumerate() {
            if self.byte(p + i as u64)? != b {
                return Ok(false);
            }
        }
        Ok(true)
    }
    fn small<'b>(&mut self, p: u64, end: u64, tmp: &'b mut [u8]) -> Result<Option<&'b [u8]>> {
        if end - p > tmp.len() as u64 {
            return Ok(None);
        }
        let n = (end - p) as usize;
        for (i, b) in tmp[..n].iter_mut().enumerate() {
            *b = self.byte(p + i as u64)?;
        }
        Ok(Some(&tmp[..n]))
    }
}

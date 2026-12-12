use super::{
    Fingerprint, PatternError, PatternKey, PatternSource, Result, fingerprint, same_pattern,
};
use faultsift_file_access::{
    ByteRange, FileAccessError, FileSnapshot, SnapshotGeneration, SnapshotValidation,
};
use faultsift_java_parser::{
    HeaderFieldErrors, HeaderMetadata, JavaLogEvent, JavaLogEventClassification, JavaLogParser,
    JavaLogProfile, JavaParserError, LocatedParsedField, LogLevel, ParsedTimestamp, ParserControl,
};
use faultsift_line_access::{LineRange, PhysicalLineCursor, ScanOptions};
use std::{mem::size_of, num::NonZeroUsize, ops::Range, sync::Arc};

#[derive(Debug, Clone, Copy)]
pub struct PatternBudget {
    pub max_patterns: usize,
    pub max_table_bytes: usize,
}
impl PatternBudget {
    /// Build-time table bytes for a given capacity on this target, including bucket heads.
    pub fn bytes_for_patterns(count: usize) -> Option<usize> {
        count.checked_mul(SLOT_BYTES)
    }
}
#[derive(Debug, Clone, Copy)]
pub struct AggregateOptions {
    pub budget: PatternBudget,
    pub scan: ScanOptions,
    /// One read window per side of the exact comparison.
    pub read_window: NonZeroUsize,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BudgetResource {
    Patterns,
    TableBytes,
}
#[derive(Debug, Clone, Copy)]
pub struct BudgetFailure {
    pub resource: BudgetResource,
    /// All three quantities use the unit of the limiting resource.
    pub limit: usize,
    pub used: usize,
    pub required: usize,
    pub generation: SnapshotGeneration,
    pub event_bytes: ByteRange,
    pub event_lines: LineRange,
}
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct AggregateCounts {
    pub events: u64,
    pub eligible: u64,
    pub fallback: u64,
    pub missing_logger: u64,
    pub empty_logger: u64,
    pub invalid_logger: u64,
    pub no_failure_evidence: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PatternSample {
    pub generation: SnapshotGeneration,
    pub bytes: ByteRange,
    pub lines: LineRange,
    pub timestamp: LocatedParsedField<ParsedTimestamp>,
}

#[derive(Debug)]
pub struct PatternGroup {
    pub fingerprint: Fingerprint,
    pub representative: PatternKey,
    pub count: u64,
    pub first: PatternSample,
    /// Only stored on the second and subsequent occurrences.
    pub last_distinct: Option<PatternSample>,
}
impl PatternGroup {
    pub fn last(&self) -> &PatternSample {
        self.last_distinct.as_ref().unwrap_or(&self.first)
    }
}
#[derive(Debug)]
struct Entry {
    group: PatternGroup,
    next: usize,
}
const NO_ENTRY: usize = usize::MAX;
const SLOT_BYTES: usize = size_of::<Entry>() + size_of::<usize>();

/// Published only after successful EOF validation. Range queries borrow entries
/// in first-occurrence order and never copy the complete result set.
#[derive(Debug)]
pub struct PatternSet {
    generation: SnapshotGeneration,
    profile: JavaLogProfile,
    counts: AggregateCounts,
    entries: Vec<Entry>,
}
impl PatternSet {
    pub fn generation(&self) -> SnapshotGeneration {
        self.generation
    }
    pub fn profile(&self) -> JavaLogProfile {
        self.profile
    }
    pub fn counts(&self) -> AggregateCounts {
        self.counts
    }
    pub fn len(&self) -> usize {
        self.entries.len()
    }
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
    pub fn groups(
        &self,
        range: Range<usize>,
    ) -> Option<impl ExactSizeIterator<Item = &PatternGroup>> {
        Some(self.entries.get(range)?.iter().map(|entry| &entry.group))
    }
}

fn increment(n: &mut u64) -> Result<()> {
    *n = n.checked_add(1).ok_or(PatternError::Overflow)?;
    Ok(())
}
impl AggregateCounts {
    fn eligible_header(&mut self, e: &JavaLogEvent) -> Result<Option<HeaderMetadata>> {
        increment(&mut self.events)?;
        let skipped = if e.classification == JavaLogEventClassification::Fallback {
            &mut self.fallback
        } else if let Some(h) = e.header {
            match h.logger {
                None => &mut self.missing_logger,
                Some(r) if r.length().get() == 0 => &mut self.empty_logger,
                Some(_) if h.field_errors.contains(HeaderFieldErrors::LOGGER) => {
                    &mut self.invalid_logger
                }
                Some(_)
                    if matches!(
                        h.level.parsed,
                        Some(LogLevel::Warn | LogLevel::Error | LogLevel::Fatal)
                    ) || e.exception.primary_class.is_some() =>
                {
                    increment(&mut self.eligible)?;
                    return Ok(Some(h));
                }
                _ => &mut self.no_failure_evidence,
            }
        } else {
            &mut self.missing_logger
        };
        increment(skipped)?;
        Ok(None)
    }
}
struct Table {
    entries: Vec<Entry>,
    heads: Vec<usize>,
    budget: PatternBudget,
    capacity: usize,
}
impl Table {
    fn new(budget: PatternBudget) -> Self {
        Self {
            entries: Vec::new(),
            heads: Vec::new(),
            budget,
            capacity: budget.max_patterns.min(budget.max_table_bytes / SLOT_BYTES),
        }
    }
    fn bucket(&self, digest: Fingerprint) -> usize {
        let prefix = u64::from_le_bytes(
            digest[..8]
                .try_into()
                .expect("eight-byte fingerprint prefix"),
        );
        (prefix % self.capacity as u64) as usize
    }
    fn admit(&self, e: &JavaLogEvent) -> Result<()> {
        let n = self.entries.len();
        if n < self.capacity {
            return Ok(());
        }
        let next = n.checked_add(1).ok_or(PatternError::Overflow)?;
        let (resource, limit, used, required) = if n == self.budget.max_patterns {
            (BudgetResource::Patterns, self.budget.max_patterns, n, next)
        } else {
            (
                BudgetResource::TableBytes,
                self.budget.max_table_bytes,
                n * SLOT_BYTES,
                PatternBudget::bytes_for_patterns(next).ok_or(PatternError::Overflow)?,
            )
        };
        Err(Self::budget_failure(e, resource, limit, used, required))
    }
    fn budget_failure(
        e: &JavaLogEvent,
        resource: BudgetResource,
        limit: usize,
        used: usize,
        required: usize,
    ) -> PatternError {
        PatternError::BudgetExceeded(BudgetFailure {
            resource,
            limit,
            used,
            required,
            generation: e.generation,
            event_bytes: e.physical_range,
            event_lines: e.line_range,
        })
    }
    fn reserve(&mut self, event: &JavaLogEvent) -> Result<()> {
        // A single fallible reservation for each array. There is no resize overlap.
        self.heads
            .try_reserve_exact(self.capacity)
            .map_err(|_| PatternError::Allocation)?;
        self.entries
            .try_reserve_exact(self.capacity)
            .map_err(|_| PatternError::Allocation)?;
        let bytes = self
            .entries
            .capacity()
            .checked_mul(size_of::<Entry>())
            .and_then(|n| {
                self.heads
                    .capacity()
                    .checked_mul(size_of::<usize>())
                    .and_then(|heads| n.checked_add(heads))
            })
            .ok_or(PatternError::Overflow)?;
        if bytes > self.budget.max_table_bytes {
            return Err(Self::budget_failure(
                event,
                BudgetResource::TableBytes,
                self.budget.max_table_bytes,
                0,
                bytes,
            ));
        }
        self.heads.resize(self.capacity, NO_ENTRY);
        Ok(())
    }
    fn record(
        &mut self,
        e: &JavaLogEvent,
        h: HeaderMetadata,
        digest: Fingerprint,
        key: PatternKey,
        source: &mut PatternSource<'_>,
        rep: &mut PatternSource<'_>,
    ) -> Result<usize> {
        let sample = PatternSample {
            generation: e.generation,
            bytes: e.physical_range,
            lines: e.line_range,
            timestamp: h.timestamp,
        };
        if !self.heads.is_empty() {
            let mut i = self.heads[self.bucket(digest)];
            while i != NO_ENTRY {
                let entry = &mut self.entries[i];
                if entry.group.fingerprint == digest
                    && same_pattern(key, entry.group.representative, source, rep)?
                {
                    increment(&mut entry.group.count)?;
                    entry.group.last_distinct = Some(sample);
                    return Ok(i);
                }
                i = entry.next;
            }
        }
        self.admit(e)?;
        if self.heads.is_empty() {
            self.reserve(e)?;
        }
        let bucket = self.bucket(digest);
        let index = self.entries.len();
        self.entries.push(Entry {
            group: PatternGroup {
                fingerprint: digest,
                representative: key,
                count: 1,
                first: sample,
                last_distinct: None,
            },
            next: self.heads[bucket],
        });
        self.heads[bucket] = index;
        Ok(index)
    }
}

/// One private build for a freshly constructed parser, snapshot and profile.
pub fn aggregate(
    snapshot: Arc<FileSnapshot>,
    profile: JavaLogProfile,
    options: AggregateOptions,
    cancel: &dyn Fn() -> bool,
) -> Result<PatternSet> {
    let result = scan_groups(
        &snapshot,
        profile,
        options,
        cancel,
        |_| {},
        fingerprint,
        |_, _| Ok::<_, PatternError>(()),
    )?;
    validate_build(&snapshot, cancel)?;
    Ok(result)
}

/// Emits the verified insertion-order group index for each finalized event.
/// The caller owns the private result until validate_build succeeds.
pub(crate) fn scan_groups<E: From<PatternError>>(
    snapshot: &Arc<FileSnapshot>,
    profile: JavaLogProfile,
    options: AggregateOptions,
    cancel: &dyn Fn() -> bool,
    mut progress: impl FnMut(u64),
    digest: impl Fn(PatternKey, &mut PatternSource<'_>) -> Result<Fingerprint>,
    mut observe: impl FnMut(&JavaLogEvent, Option<usize>) -> std::result::Result<(), E>,
) -> std::result::Result<PatternSet, E> {
    let mut source = PatternSource::new(snapshot, options.read_window, cancel)?;
    source.check()?;
    let mut representative = PatternSource::new(snapshot, options.read_window, cancel)?;
    let cursor = PhysicalLineCursor::new(snapshot.clone(), options.scan)
        .map_err(|e| PatternError::Parser(JavaParserError::LineAccess(e)))?;
    let mut parser = JavaLogParser::new(profile, cursor);
    let mut table = Table::new(options.budget);
    let mut counts = AggregateCounts::default();
    let control = || {
        if cancel() {
            ParserControl::Cancel
        } else {
            ParserControl::Continue
        }
    };
    while let Some(event) = parser
        .next_event_with_progress(control, &mut progress)
        .map_err(|e| match e {
            JavaParserError::Cancelled => PatternError::Cancelled,
            e => PatternError::Parser(e),
        })?
    {
        let group = if let Some(h) = counts.eligible_header(&event)? {
            let key = PatternKey::from_event(&event);
            let hash = digest(key, &mut source)?;
            Some(table.record(&event, h, hash, key, &mut source, &mut representative)?)
        } else {
            None
        };
        observe(&event, group)?;
    }
    Ok(PatternSet {
        generation: snapshot.generation(),
        profile,
        counts,
        entries: table.entries,
    })
}

pub(crate) fn validate_build(snapshot: &FileSnapshot, cancel: &dyn Fn() -> bool) -> Result<()> {
    if cancel() {
        return Err(PatternError::Cancelled);
    }
    if let SnapshotValidation::Stale(reason) = snapshot.validate()? {
        return Err(FileAccessError::StaleSnapshot { reason }.into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::patterns::fixture::Fixture;
    use faultsift_file_access::ByteLength;
    use std::{cell::Cell, io::Write};

    #[test]
    fn forced_digest_collisions_coexist_and_replay_the_first_representative() {
        let f = Fixture::write(|w| {
            for (logger, id) in [("A", 1), ("B", 2), ("A", 3), ("B", 4)] {
                writeln!(
                    w,
                    "2026-09-03 10:15:20.123 [main] FATAL {logger} - orderId={id}"
                )
                .unwrap();
            }
        });
        let opts = AggregateOptions {
            scan: ScanOptions::new(ByteLength::new(9)).unwrap(),
            read_window: 3.try_into().unwrap(),
            budget: PatternBudget {
                max_patterns: 2,
                max_table_bytes: PatternBudget::bytes_for_patterns(2).unwrap(),
            },
        };
        let snap = f.snapshot();
        let profile = JavaLogProfile::Log4j2DateThreadLevelLogger;
        let mut indices = Vec::new();
        let set = scan_groups(
            &snap,
            profile,
            opts,
            &|| false,
            |_| {},
            |_, _| Ok([1; 32]),
            |_, index| {
                indices.push(index);
                Ok::<_, PatternError>(())
            },
        )
        .unwrap();
        assert_eq!(indices, [Some(0), Some(1), Some(0), Some(1)]);
        assert_eq!(set.counts().eligible, 4);
        let groups: Vec<_> = set.groups(0..2).unwrap().collect();
        for (i, g) in groups.iter().enumerate() {
            assert_eq!(g.count, 2);
            assert_eq!(g.first.lines.start().get(), i as u64);
            assert_eq!(g.last().lines.start().get(), (i + 2) as u64);
        }
        // Cancel immediately after the third digest, with two groups already stored.
        let hashed = Cell::new(0);
        let aborted = scan_groups(
            &snap,
            profile,
            opts,
            &|| hashed.get() == 3,
            |_| {},
            |_, _| {
                hashed.set(hashed.get() + 1);
                Ok([1; 32])
            },
            |_, _| Ok::<_, PatternError>(()),
        );
        assert!(matches!(aborted, Err(PatternError::Cancelled)));
    }

    #[test]
    fn counters_do_not_wrap() {
        let mut n = u64::MAX;
        assert!(matches!(increment(&mut n), Err(PatternError::Overflow)));
        assert_eq!(n, u64::MAX);
    }
}

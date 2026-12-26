//! Exact occurrence counts for a single snapshot and profile (ADR-0007).
use crate::patterns::{
    AggregateOptions, PatternError, PatternSet, fingerprint, scan_groups, validate_build,
};
use faultsift_file_access::{ByteRange, FileSnapshot, SnapshotGeneration};
use faultsift_java_parser::{JavaLogEvent, JavaLogProfile, LogLevel, ParsedTimestamp};
use faultsift_line_access::LineRange;
use std::{collections::HashMap, fmt, hash::Hash, num::NonZeroU32, ops::Range, sync::Arc};

#[derive(Debug, Clone, Copy)]
pub struct TimelineOptions {
    pub patterns: AggregateOptions,
    pub width_seconds: NonZeroU32,
    /// Maximum number of distinct materialized bucket starts.
    pub max_buckets: usize,
    /// Maximum number of distinct (bucket start, pattern index) pairs.
    pub max_pattern_buckets: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TimeAxis {
    Utc,
    /// Wall-clock seconds since local 1970-01-01 midnight. No offset is inferred.
    LocalCivil,
}

impl TimeAxis {
    fn for_profile(profile: JavaLogProfile) -> Self {
        match profile {
            JavaLogProfile::SpringBootModern => Self::Utc,
            JavaLogProfile::SpringBootClassic
            | JavaLogProfile::LogbackDateThreadLevelLogger
            | JavaLogProfile::Log4j2DateThreadLevelLogger => Self::LocalCivil,
        }
    }
    fn bucket_start(self, time: ParsedTimestamp, width: NonZeroU32) -> Result<i64, TimelineError> {
        let seconds = match self {
            Self::Utc => time.absolute_instant().map(|t| t.unix_seconds),
            Self::LocalCivil => time.civil_seconds(),
        }
        .ok_or(TimelineError::Overflow)?;
        let width = i64::from(width.get());
        seconds
            .div_euclid(width)
            .checked_mul(width)
            .ok_or(TimelineError::Overflow)
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct SeriesCounts {
    pub warn: u64,
    pub error: u64,
    pub pattern_events: u64,
}
impl SeriesCounts {
    fn record(&mut self, level: Option<LogLevel>, grouped: bool) -> Result<(), TimelineError> {
        match level {
            Some(LogLevel::Warn) => increment(&mut self.warn)?,
            Some(LogLevel::Error) => increment(&mut self.error)?,
            _ => {}
        }
        if grouped {
            increment(&mut self.pattern_events)?;
        }
        Ok(())
    }
}

/// Includes events contributing to none of the three series.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct UntimedCounts {
    pub events: u64,
    pub series: SeriesCounts,
}
#[derive(Debug, PartialEq, Eq)]
pub struct TimeBucket {
    pub start_second: i64,
    pub counts: SeriesCounts,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SeriesPeak {
    /// Zero-based position among all occupied buckets in chronological order.
    pub bucket_index: usize,
    pub start_second: i64,
    pub count: u64,
}
/// Original name used by the severity-only query.
pub use SeriesPeak as SeverityPeak;
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct SeverityPeaks {
    pub warn: Option<SeverityPeak>,
    pub error: Option<SeverityPeak>,
}
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct TimelinePeaks {
    pub severity: SeverityPeaks,
    /// Maximum grouped event count, including repeated occurrences of a group.
    pub pattern_events: Option<SeriesPeak>,
}
#[derive(Debug, PartialEq, Eq)]
pub struct PatternBucket {
    pub start_second: i64,
    /// Index in this timeline's accompanying PatternSet.
    pub group_index: usize,
    pub occurrences: u64,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FrequentPattern {
    pub group_index: usize,
    /// Zero-based position in scope. For the whole file this equals `group_index`.
    pub position: usize,
    pub occurrences: u64,
    pub tied: bool,
}
impl FrequentPattern {
    /// First maximum in file order, including untimed occurrences. Empty sets return None.
    pub fn in_file(patterns: &PatternSet) -> Option<Self> {
        let mut best = None;
        for (index, group) in patterns.groups(0..patterns.len())?.enumerate() {
            Self::consider(&mut best, index, index, group.count);
        }
        best
    }

    /// First maximum in a single bucket from [`Timeline::pattern_buckets`].
    /// Returns None for empty input or rows spanning multiple buckets.
    pub fn in_bucket(rows: &[PatternBucket]) -> Option<Self> {
        let start = rows.first()?.start_second;
        let mut best = None;
        for (position, row) in rows.iter().enumerate() {
            if row.start_second != start {
                return None;
            }
            Self::consider(&mut best, row.group_index, position, row.occurrences);
        }
        best
    }

    fn consider(best: &mut Option<Self>, group_index: usize, position: usize, occurrences: u64) {
        match best {
            Some(current) if occurrences < current.occurrences => {}
            Some(current) if occurrences == current.occurrences => current.tied = true,
            _ => {
                *best = Some(Self {
                    group_index,
                    position,
                    occurrences,
                    tied: false,
                });
            }
        }
    }
}
/// Whole-snapshot activity for one group. Gaps do not count as active buckets.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PatternActivity {
    pub active_buckets: usize,
    pub untimed: u64,
    /// Absent when no occurrence has a usable timestamp.
    pub range: Option<ActivityRange>,
}
/// Chronological bucket starts on the timeline's axis, independent of file order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ActivityRange {
    pub first_second: i64,
    pub last_second: i64,
    pub peak_second: i64,
    pub peak_count: u64,
}
/// Count at the requested bucket and adjacent active bucket starts for the same group.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PatternNeighbors {
    pub previous_second: Option<i64>,
    pub next_second: Option<i64>,
    pub occurrences: u64,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapacityResource {
    Buckets,
    PatternBuckets,
}

#[derive(Debug)]
pub enum TimelineError {
    Patterns(PatternError),
    Capacity {
        resource: CapacityResource,
        limit: usize,
        generation: SnapshotGeneration,
        event_bytes: ByteRange,
        event_lines: LineRange,
    },
    Allocation,
    Overflow,
}
impl From<PatternError> for TimelineError {
    fn from(e: PatternError) -> Self {
        Self::Patterns(e)
    }
}
impl fmt::Display for TimelineError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "timeline build failed: {self:?}")
    }
}
impl std::error::Error for TimelineError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        if let Self::Patterns(e) = self {
            Some(e)
        } else {
            None
        }
    }
}

fn increment(n: &mut u64) -> Result<(), TimelineError> {
    *n = n.checked_add(1).ok_or(TimelineError::Overflow)?;
    Ok(())
}

#[derive(Debug)]
pub struct Timeline {
    patterns: PatternSet,
    width: NonZeroU32,
    buckets: Vec<TimeBucket>,
    activity: Vec<PatternBucket>,
    missing: UntimedCounts,
    invalid: UntimedCounts,
}
impl Timeline {
    pub fn patterns(&self) -> &PatternSet {
        &self.patterns
    }
    pub fn axis(&self) -> TimeAxis {
        TimeAxis::for_profile(self.patterns.profile())
    }
    pub fn width_seconds(&self) -> NonZeroU32 {
        self.width
    }
    /// Map a parsed timestamp from this profile to the start second of its bucket.
    /// Uses the build's time axis and width, without testing whether the bucket is occupied.
    pub fn bucket_start(&self, time: ParsedTimestamp) -> Result<i64, TimelineError> {
        self.axis().bucket_start(time, self.width)
    }
    pub fn missing_time(&self) -> UntimedCounts {
        self.missing
    }
    pub fn invalid_time(&self) -> UntimedCounts {
        self.invalid
    }
    /// Earliest positive maximum per severity, in one pass over sorted, timed buckets.
    pub fn severity_peaks(&self) -> SeverityPeaks {
        self.peaks().severity
    }
    /// Earliest positive maximum per series, in one pass over sorted, timed buckets.
    pub fn peaks(&self) -> TimelinePeaks {
        let mut peaks = TimelinePeaks::default();
        for (bucket_index, bucket) in self.buckets.iter().enumerate() {
            for (peak, count) in [
                (&mut peaks.severity.warn, bucket.counts.warn),
                (&mut peaks.severity.error, bucket.counts.error),
                (&mut peaks.pattern_events, bucket.counts.pattern_events),
            ] {
                if count > peak.map_or(0, |p| p.count) {
                    *peak = Some(SeriesPeak {
                        bucket_index,
                        start_second: bucket.start_second,
                        count,
                    });
                }
            }
        }
        peaks
    }
    /// All populated buckets intersecting [start, end) on this timeline's axis.
    /// Returns a borrowed empty slice for an empty or reversed window.
    pub fn buckets(&self, seconds: Range<i64>) -> &[TimeBucket] {
        window(&self.buckets, seconds, self.width, |b| b.start_second)
    }
    /// Group activity in the same window, ordered by bucket start and group index.
    pub fn pattern_buckets(&self, seconds: Range<i64>) -> &[PatternBucket] {
        window(&self.activity, seconds, self.width, |b| b.start_second)
    }
    /// Summarize one group in a single pass over occupied pairs. Unknown indices return None.
    pub fn pattern_activity(&self, index: usize) -> Option<PatternActivity> {
        let group = self.patterns.groups(index..index.checked_add(1)?)?.next()?;
        let mut result = PatternActivity {
            active_buckets: 0,
            untimed: group.count,
            range: None,
        };
        for row in self.activity.iter().filter(|row| row.group_index == index) {
            // Each timed occurrence belongs to exactly one (bucket, group) pair.
            result.untimed = result.untimed.checked_sub(row.occurrences)?;
            result.active_buckets += 1;
            let range = result.range.get_or_insert(ActivityRange {
                first_second: row.start_second,
                last_second: row.start_second,
                peak_second: row.start_second,
                peak_count: row.occurrences,
            });
            range.last_second = row.start_second;
            if row.occurrences > range.peak_count {
                range.peak_second = row.start_second;
                range.peak_count = row.occurrences;
            }
        }
        Some(result)
    }
    /// Requires an exact occupied pair. Only walk the gaps to the nearest matches.
    pub fn pattern_neighbors(&self, index: usize, start_second: i64) -> Option<PatternNeighbors> {
        let pos = self
            .activity
            .binary_search_by_key(&(start_second, index), |row| {
                (row.start_second, row.group_index)
            })
            .ok()?;
        let same_group =
            |row: &PatternBucket| (row.group_index == index).then_some(row.start_second);
        Some(PatternNeighbors {
            previous_second: self.activity[..pos].iter().rev().find_map(same_group),
            next_second: self.activity[pos + 1..].iter().find_map(same_group),
            occurrences: self.activity[pos].occurrences,
        })
    }
}

fn window<T>(
    rows: &[T],
    seconds: Range<i64>,
    width: NonZeroU32,
    start: impl Fn(&T) -> i64,
) -> &[T] {
    if seconds.is_empty() {
        return &[];
    }
    let first =
        rows.partition_point(|r| start(r).saturating_add(i64::from(width.get())) <= seconds.start);
    let end = rows.partition_point(|r| start(r) < seconds.end);
    &rows[first..end]
}

// The index is private scratch. The rows are reused as the sorted result.
// Reserve before both insertions so growth is fallible. Each key uses fixed-size storage.
struct SparseRows<K, V> {
    indices: HashMap<K, usize>,
    rows: Vec<V>,
    limit: usize,
    resource: CapacityResource,
}
impl<K: Eq + Hash, V> SparseRows<K, V> {
    fn new(limit: usize, resource: CapacityResource) -> Self {
        Self {
            indices: HashMap::new(),
            rows: Vec::new(),
            limit,
            resource,
        }
    }
    fn row(&mut self, key: K, initial: V, e: &JavaLogEvent) -> Result<&mut V, TimelineError> {
        if let Some(&i) = self.indices.get(&key) {
            return Ok(&mut self.rows[i]);
        }
        let i = self.rows.len();
        if i == self.limit {
            return Err(TimelineError::Capacity {
                resource: self.resource,
                limit: self.limit,
                generation: e.generation,
                event_bytes: e.physical_range,
                event_lines: e.line_range,
            });
        }
        self.indices
            .try_reserve(1)
            .map_err(|_| TimelineError::Allocation)?;
        self.rows
            .try_reserve(1)
            .map_err(|_| TimelineError::Allocation)?;
        self.indices.insert(key, i);
        self.rows.push(initial);
        Ok(&mut self.rows[i])
    }
}

struct Builder {
    axis: TimeAxis,
    width: NonZeroU32,
    totals: SparseRows<i64, TimeBucket>,
    activity: SparseRows<(i64, usize), PatternBucket>,
    missing: UntimedCounts,
    invalid: UntimedCounts,
}
impl Builder {
    fn observe(&mut self, event: &JavaLogEvent, group: Option<usize>) -> Result<(), TimelineError> {
        let level = event.header.and_then(|h| h.level.parsed);
        let time = event.header.map(|h| h.timestamp);
        let Some(timestamp) = time.and_then(|t| t.parsed) else {
            let counter = if time.is_some() {
                &mut self.invalid
            } else {
                &mut self.missing
            };
            increment(&mut counter.events)?;
            return counter.series.record(level, group.is_some());
        };
        if group.is_none() && !matches!(level, Some(LogLevel::Warn | LogLevel::Error)) {
            return Ok(());
        }
        let start_second = self.axis.bucket_start(timestamp, self.width)?;
        let total = self.totals.row(
            start_second,
            TimeBucket {
                start_second,
                counts: SeriesCounts::default(),
            },
            event,
        )?;
        total.counts.record(level, group.is_some())?;
        if let Some(group_index) = group {
            let row = self.activity.row(
                (start_second, group_index),
                PatternBucket {
                    start_second,
                    group_index,
                    occurrences: 0,
                },
                event,
            )?;
            increment(&mut row.occurrences)?;
        }
        Ok(())
    }
}

/// Build both results privately in one traversal. The only externally visible
/// result is returned after the final control callback and snapshot validation.
pub fn build_timeline(
    snapshot: Arc<FileSnapshot>,
    profile: JavaLogProfile,
    options: TimelineOptions,
    cancel: &dyn Fn() -> bool,
) -> Result<Timeline, TimelineError> {
    build_timeline_with_progress(snapshot, profile, options, cancel, |_| {})
}

/// Reports zero followed by absolute consumed scan-buffer ends, excluding
/// pattern replay. Reaching the captured length does not imply success.
pub fn build_timeline_with_progress(
    snapshot: Arc<FileSnapshot>,
    profile: JavaLogProfile,
    options: TimelineOptions,
    cancel: &dyn Fn() -> bool,
    mut progress: impl FnMut(u64),
) -> Result<Timeline, TimelineError> {
    progress(0);
    let mut build = Builder {
        axis: TimeAxis::for_profile(profile),
        width: options.width_seconds,
        totals: SparseRows::new(options.max_buckets, CapacityResource::Buckets),
        activity: SparseRows::new(
            options.max_pattern_buckets,
            CapacityResource::PatternBuckets,
        ),
        missing: UntimedCounts::default(),
        invalid: UntimedCounts::default(),
    };
    let patterns = scan_groups(
        &snapshot,
        profile,
        options.patterns,
        cancel,
        progress,
        fingerprint,
        |event, group| build.observe(event, group),
    )?;
    let mut buckets = build.totals.rows;
    let mut activity = build.activity.rows;
    drop(build.totals.indices);
    drop(build.activity.indices);
    buckets.sort_unstable_by_key(|r| r.start_second);
    activity.sort_unstable_by_key(|r| (r.start_second, r.group_index));
    validate_build(&snapshot, cancel)?;
    Ok(Timeline {
        patterns,
        width: options.width_seconds,
        buckets,
        activity,
        missing: build.missing,
        invalid: build.invalid,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn occurrence_counters_do_not_wrap() {
        let mut n = u64::MAX;
        assert!(matches!(increment(&mut n), Err(TimelineError::Overflow)));
        assert_eq!(n, u64::MAX);
    }
}

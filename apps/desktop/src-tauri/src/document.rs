use crate::error::Reply;
use faultsift_core::{
    patterns::{AggregateCounts, AggregateOptions, PatternBudget, PatternGroup, PatternSample},
    timeline::{
        FrequentPattern, SeriesCounts, SeriesPeak, TimeAxis, Timeline, TimelineOptions,
        TimelinePeaks, build_timeline_with_progress,
    },
};
use faultsift_file_access::{
    ByteLength, ByteOffset, ByteRange, FileAccessOptions, FileSnapshot, SnapshotValidation,
};
use faultsift_java_parser::{ExceptionStatus, JavaLogProfile, ParsedTimestamp, TimestampTimezone};
use faultsift_line_access::{ScanOptions, completes_line_terminator};
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::Arc};

const TIME_ROWS: usize = 16;
const GROUP_ROWS: usize = 20;
const LOGGER_PREVIEW_BYTES: usize = 96;
const PREVIEW_BYTES: usize = 192;
const CHUNK: u64 = 8192;
const WIDTH: i64 = 60;

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Profile {
    SpringModern,
    SpringClassic,
    Logback,
    Log4j2,
}
impl From<Profile> for JavaLogProfile {
    fn from(p: Profile) -> Self {
        match p {
            Profile::SpringModern => Self::SpringBootModern,
            Profile::SpringClassic => Self::SpringBootClassic,
            Profile::Logback => Self::LogbackDateThreadLevelLogger,
            Profile::Log4j2 => Self::Log4j2DateThreadLevelLogger,
        }
    }
}
impl From<JavaLogProfile> for Profile {
    fn from(p: JavaLogProfile) -> Self {
        match p {
            JavaLogProfile::SpringBootModern => Self::SpringModern,
            JavaLogProfile::SpringBootClassic => Self::SpringClassic,
            JavaLogProfile::LogbackDateThreadLevelLogger => Self::Logback,
            JavaLogProfile::Log4j2DateThreadLevelLogger => Self::Log4j2,
        }
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Summary {
    pub id: String,
    name: String,
    profile: Profile,
    no_headers: bool,
    bytes: String,
    events: String,
    groups: usize,
    grouping: Grouping,
    utc: bool,
    missing: String,
    invalid: String,
    missing_series: UntimedSeries,
    invalid_series: UntimedSeries,
    error_peak: Option<Peak>,
    warn_peak: Option<Peak>,
    pattern_peak: Option<Peak>,
    global_most_frequent: Option<MostFrequent>,
}
#[derive(Serialize)]
struct UntimedSeries {
    warn: String,
    error: String,
    patterns: String,
}
impl From<SeriesCounts> for UntimedSeries {
    fn from(counts: SeriesCounts) -> Self {
        Self {
            warn: counts.warn.to_string(),
            error: counts.error.to_string(),
            patterns: counts.pattern_events.to_string(),
        }
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Grouping {
    eligible: String,
    fallback: String,
    missing_logger: String,
    empty_logger: String,
    invalid_logger: String,
    no_failure_evidence: String,
}
impl From<AggregateCounts> for Grouping {
    fn from(counts: AggregateCounts) -> Self {
        Self {
            eligible: counts.eligible.to_string(),
            fallback: counts.fallback.to_string(),
            missing_logger: counts.missing_logger.to_string(),
            empty_logger: counts.empty_logger.to_string(),
            invalid_logger: counts.invalid_logger.to_string(),
            no_failure_evidence: counts.no_failure_evidence.to_string(),
        }
    }
}
#[derive(Serialize)]
struct Peak {
    start: i64,
    page: usize,
    count: String,
}
impl From<SeriesPeak> for Peak {
    fn from(peak: SeriesPeak) -> Self {
        Self {
            start: peak.start_second,
            page: peak.bucket_index / TIME_ROWS,
            count: peak.count.to_string(),
        }
    }
}
#[derive(Serialize)]
pub(crate) struct Page<T> {
    pub rows: Vec<T>,
    pub total: usize,
}
#[derive(Serialize)]
pub(crate) struct Bucket {
    start: i64,
    previous: Option<i64>,
    warn: String,
    error: String,
    patterns: String,
    groups: usize,
}
#[derive(Serialize)]
pub(crate) struct MinuteLocation {
    exact: Option<TimelineMinute>,
    previous: Option<TimelineMinute>,
    next: Option<TimelineMinute>,
}
#[derive(Serialize)]
struct TimelineMinute {
    start: i64,
    page: usize,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PatternPage {
    pub rows: Vec<Group>,
    pub total: usize,
    most_frequent: Option<MostFrequent>,
}
#[derive(Serialize)]
struct MostFrequent {
    index: usize,
    page: usize,
    count: String,
    tied: bool,
}
impl From<FrequentPattern> for MostFrequent {
    fn from(pattern: FrequentPattern) -> Self {
        Self {
            index: pattern.group_index,
            page: pattern.position / GROUP_ROWS,
            count: pattern.occurrences.to_string(),
            tied: pattern.tied,
        }
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Group {
    pub index: usize,
    first_minute: Option<i64>,
    logger: String,
    logger_range: Option<PreviewRange>,
    #[serde(skip_serializing_if = "Option::is_none")]
    logger_invalid_byte: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    logger_direction: Option<PreviewControl>,
    #[serde(skip_serializing_if = "Option::is_none")]
    logger_special: Option<PreviewControl>,
    pub message: String,
    message_range: Option<PreviewRange>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message_invalid_byte: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message_direction: Option<PreviewControl>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message_special: Option<PreviewControl>,
    exception: Option<ExceptionPreview>,
    count: String,
    global: String,
}
#[derive(Default)]
struct Preview {
    text: String,
    invalid_byte: Option<u64>,
    direction: Option<PreviewControl>,
    special: Option<PreviewControl>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PreviewControl {
    offset: String,
    code_point: u32,
}
#[derive(Serialize)]
struct PreviewRange {
    start: String,
    end: String,
    truncated: bool,
}
fn preview_range(range: Option<ByteRange>, limit: usize) -> Option<PreviewRange> {
    range.filter(|r| !r.is_empty()).map(|r| PreviewRange {
        start: r.offset().get().to_string(),
        end: r.end().get().to_string(),
        truncated: r.length().get() > limit as u64,
    })
}
#[derive(Serialize)]
struct ExceptionPreview {
    primary: Option<ClassPreview>,
    cause: Option<ClassPreview>,
    partial: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ClassPreview {
    name: String,
    page: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    end_page: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    truncated_start: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum ClassKind {
    Primary,
    Cause,
}
#[derive(Serialize)]
struct PageSpan {
    start: usize,
    end: usize,
}
#[derive(Serialize)]
struct ClassSpan {
    kind: ClassKind,
    start: usize,
    end: usize,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Activity {
    active_minutes: usize,
    untimed: String,
    range: Option<ActivityRange>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ActivityRange {
    first: MinuteTarget,
    first_count: String,
    last: MinuteTarget,
    last_count: String,
    peak: MinuteTarget,
    count: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MinuteTarget {
    start: i64,
    timeline_page: usize,
    pattern_page: usize,
}
#[derive(Serialize)]
struct NeighborTarget {
    #[serde(flatten)]
    minute: MinuteTarget,
    count: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Neighbors {
    previous: Option<NeighborTarget>,
    next: Option<NeighborTarget>,
    count: String,
    global_page: usize,
}
#[derive(Copy, Clone, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Sample {
    First,
    Last,
}
impl Sample {
    fn select(self, group: &PatternGroup) -> &PatternSample {
        match self {
            Self::First => &group.first,
            Self::Last => group.last(),
        }
    }
}
#[derive(Serialize)]
pub(crate) struct LocatedEvidence {
    pub page: i64,
    pub evidence: Evidence,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DirectionControl {
    pub index: usize,
    pub code_point: u32,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    starts: Vec<u32>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Evidence {
    pub start: String,
    pub bytes: Vec<u8>,
    continues_previous_line: bool,
    continues_next_line: bool,
    starts_with_split_crlf: bool,
    ends_with_split_crlf: bool,
    pub invalid_utf8: Option<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    invalid_utf8_starts: Vec<u32>,
    pub direction_control: Option<DirectionControl>,
    pub sample_start: String,
    pub sample_end: String,
    pub selected_start: usize,
    pub selected_end: usize,
    logger_span: Option<PageSpan>,
    message_span: Option<PageSpan>,
    class_spans: Vec<ClassSpan>,
    pub sample_end_page: u64,
    sample_minute: Option<MinuteTarget>,
    sample_minute_count: Option<String>,
    sample_time: Option<String>,
    pub first_line: String,
    pub last_line: String,
    pub previous: bool,
    pub next: bool,
}
pub(crate) struct Document {
    snapshot: Arc<FileSnapshot>,
    timeline: Timeline,
    peaks: TimelinePeaks,
    global_most_frequent: Option<FrequentPattern>,
    name: Arc<str>,
}
fn bounds(total: usize, page: usize, size: usize) -> Reply<std::ops::Range<usize>> {
    let start = page.checked_mul(size).ok_or("页码超出范围")?;
    if start > total || (start == total && page != 0) {
        return Err("页码超出范围".into());
    }
    Ok(start..start.saturating_add(size).min(total))
}
impl Document {
    #[cfg(test)]
    pub fn access_diagnostics(&self) -> faultsift_file_access::FileAccessDiagnostics {
        self.snapshot.diagnostics()
    }

    pub fn open(path: &Path, profile: Profile, job: &crate::session::OpenJob) -> Reply<Self> {
        let access = FileAccessOptions::default().for_sequential_scan();
        let snapshot = Arc::new(FileSnapshot::open(path, access)?);
        let options = TimelineOptions {
            patterns: AggregateOptions {
                budget: PatternBudget {
                    max_patterns: 16_384,
                    max_table_bytes: 32 * 1024 * 1024,
                },
                scan: ScanOptions::new(ByteLength::new(64 * 1024))?,
                read_window: 65536.try_into().expect("positive window"),
            },
            width_seconds: 60.try_into().expect("positive width"),
            max_buckets: 100_000,
            max_pattern_buckets: 500_000,
        };
        let name: Arc<str> = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into();
        let total = snapshot.len().get();
        let timeline = build_timeline_with_progress(
            snapshot.clone(),
            profile.into(),
            options,
            &|| job.cancelled(),
            |scanned| job.record(scanned, total, &name),
        )?;
        Ok(Self {
            snapshot,
            peaks: timeline.peaks(),
            global_most_frequent: FrequentPattern::in_file(timeline.patterns())
                .filter(|target| timeline.patterns().len() > 1 && target.occurrences > 1),
            timeline,
            name,
        })
    }
    pub fn fresh(&self) -> Reply<()> {
        match self.snapshot.validate()? {
            SnapshotValidation::Unchanged => Ok(()),
            SnapshotValidation::Stale(reason) => Err(reason.into()),
        }
    }
    pub fn summary(&self, id: String) -> Summary {
        let set = self.timeline.patterns();
        let counts = set.counts();
        let missing = self.timeline.missing_time();
        let invalid = self.timeline.invalid_time();
        Summary {
            id,
            name: self.name.to_string(),
            profile: set.profile().into(),
            no_headers: counts.events > 0 && counts.events == counts.fallback,
            bytes: self.snapshot.len().get().to_string(),
            events: counts.events.to_string(),
            groups: set.len(),
            grouping: counts.into(),
            utc: self.timeline.axis() == TimeAxis::Utc,
            missing: missing.events.to_string(),
            invalid: invalid.events.to_string(),
            missing_series: missing.series.into(),
            invalid_series: invalid.series.into(),
            error_peak: self.peaks.severity.error.map(Peak::from),
            warn_peak: self.peaks.severity.warn.map(Peak::from),
            pattern_peak: self.peaks.pattern_events.map(Peak::from),
            global_most_frequent: self.global_most_frequent.map(MostFrequent::from),
        }
    }
    pub fn buckets(&self, page: usize) -> Reply<Page<Bucket>> {
        let all = self.timeline.buckets(i64::MIN..i64::MAX);
        let range = bounds(all.len(), page, TIME_ROWS)?;
        Ok(Page {
            total: all.len(),
            rows: range
                .map(|index| {
                    let b = &all[index];
                    Bucket {
                        start: b.start_second,
                        previous: index.checked_sub(1).map(|i| all[i].start_second),
                        warn: b.counts.warn.to_string(),
                        error: b.counts.error.to_string(),
                        patterns: b.counts.pattern_events.to_string(),
                        groups: self
                            .timeline
                            .pattern_buckets(b.start_second..b.start_second.saturating_add(WIDTH))
                            .len(),
                    }
                })
                .collect(),
        })
    }
    pub fn locate_minute(&self, start: i64) -> Reply<MinuteLocation> {
        if start.rem_euclid(WIDTH) != 0 {
            return Err("请输入整分钟时间".into());
        }
        let rows = self.timeline.buckets(i64::MIN..i64::MAX);
        let at = |index: usize| {
            rows.get(index).map(|row| TimelineMinute {
                start: row.start_second,
                page: index / TIME_ROWS,
            })
        };
        Ok(
            match rows.binary_search_by_key(&start, |row| row.start_second) {
                Ok(index) => MinuteLocation {
                    exact: at(index),
                    previous: None,
                    next: None,
                },
                Err(index) => MinuteLocation {
                    exact: None,
                    previous: index.checked_sub(1).and_then(at),
                    next: at(index),
                },
            },
        )
    }
    fn group(&self, index: usize) -> Reply<&PatternGroup> {
        self.timeline
            .patterns()
            .groups(index..index.checked_add(1).ok_or("模式编号超出范围")?)
            .and_then(|mut g| g.next())
            .ok_or_else(|| "模式编号超出范围".into())
    }
    fn preview(&self, range: Option<ByteRange>, limit: usize) -> Reply<Preview> {
        let Some(r) = range else {
            return Ok(Preview::default());
        };
        let truncated = r.length().get() > limit as u64;
        let n = if truncated {
            (self.boundary(r.offset().get() + limit as u64)?.offset - r.offset().get()) as usize
        } else {
            r.length().get() as usize
        };
        let mut buf = vec![0; n];
        self.snapshot.read_at(r.offset(), &mut buf)?;
        let (direction, special) = preview_controls(&buf, r.offset().get());
        let (mut text, invalid_byte) = match String::from_utf8(buf) {
            Ok(text) => (text, None),
            Err(error) => {
                // The invalid byte lies within the checked range, even after boundary alignment.
                let offset = r.offset().get() + error.utf8_error().valid_up_to() as u64;
                let text = String::from_utf8_lossy(error.as_bytes()).into_owned();
                (text, Some(offset))
            }
        };
        if truncated {
            text.push('…');
        }
        Ok(Preview {
            text,
            invalid_byte,
            direction,
            special,
        })
    }
    fn class_preview(
        &self,
        first: ByteRange,
        range: Option<ByteRange>,
    ) -> Reply<Option<ClassPreview>> {
        let Some(class) = range else { return Ok(None) };
        let (page, end_page) = class_pages(first, class)?;
        let truncated = class.length().get() > PREVIEW_BYTES as u64;
        Ok(Some(ClassPreview {
            name: self.preview(range, PREVIEW_BYTES)?.text,
            page,
            end_page: (truncated || page != end_page).then_some(end_page),
            truncated_start: truncated.then(|| class.offset().get().to_string()),
        }))
    }
    pub fn groups(&self, bucket: Option<i64>, page: usize) -> Reply<PatternPage> {
        let activity = if let Some(t) = bucket {
            let end = t.checked_add(WIDTH).ok_or("时间桶超出范围")?;
            if t.rem_euclid(WIDTH) != 0 || self.timeline.buckets(t..end).is_empty() {
                return Err("时间桶不存在".into());
            }
            Some(self.timeline.pattern_buckets(t..end))
        } else {
            None
        };
        let total = activity.map_or_else(|| self.timeline.patterns().len(), |a| a.len());
        let mut rows = Vec::new();
        for pos in bounds(total, page, GROUP_ROWS)? {
            let index = activity.map_or(pos, |a| a[pos].group_index);
            let group = self.group(index)?;
            let (logger, message) = group.representative.preview_fields();
            let logger_preview = self.preview(logger, LOGGER_PREVIEW_BYTES)?;
            let message_preview = self.preview(message, PREVIEW_BYTES)?;
            let (status, primary, cause) = group.representative.exception_fields();
            rows.push(Group {
                index,
                first_minute: group
                    .first
                    .timestamp
                    .parsed
                    .map(|time| self.timeline.bucket_start(time))
                    .transpose()?,
                logger: logger_preview.text,
                logger_range: preview_range(logger, LOGGER_PREVIEW_BYTES),
                logger_invalid_byte: logger_preview.invalid_byte.map(|offset| offset.to_string()),
                logger_direction: logger_preview.direction,
                logger_special: logger_preview.special,
                message: message_preview.text,
                message_range: preview_range(message, PREVIEW_BYTES),
                message_invalid_byte: message_preview
                    .invalid_byte
                    .map(|offset| offset.to_string()),
                message_direction: message_preview.direction,
                message_special: message_preview.special,
                exception: match status {
                    ExceptionStatus::None => None,
                    ExceptionStatus::Recognized | ExceptionStatus::Partial => {
                        Some(ExceptionPreview {
                            primary: self.class_preview(group.first.bytes, primary)?,
                            cause: self.class_preview(group.first.bytes, cause)?,
                            partial: status == ExceptionStatus::Partial,
                        })
                    }
                },
                count: activity
                    .map_or(group.count, |a| a[pos].occurrences)
                    .to_string(),
                global: group.count.to_string(),
            });
        }
        let most_frequent = activity
            .filter(|rows| rows.len() > 1)
            .and_then(FrequentPattern::in_bucket)
            .filter(|pattern| pattern.occurrences > 1)
            .map(MostFrequent::from);
        Ok(PatternPage {
            rows,
            total,
            most_frequent,
        })
    }
    fn minute_target(&self, start: i64, index: usize) -> Reply<MinuteTarget> {
        self.minute_target_with_count(start, index)
            .map(|(target, _)| target)
    }
    fn minute_target_with_count(&self, start: i64, index: usize) -> Reply<(MinuteTarget, u64)> {
        let end = start.checked_add(WIDTH).ok_or("时间桶超出范围")?;
        let bucket = self.locate_minute(start)?.exact.ok_or("时间桶不存在")?;
        // The global group index is a key, not its position in this minute.
        let rows = self.timeline.pattern_buckets(start..end);
        let position = rows
            .binary_search_by_key(&index, |row| row.group_index)
            .map_err(|_| "该时间桶中没有此模式")?;
        let target = MinuteTarget {
            start,
            timeline_page: bucket.page,
            pattern_page: position / GROUP_ROWS,
        };
        Ok((target, rows[position].occurrences))
    }
    pub fn pattern_activity(&self, index: usize) -> Reply<Activity> {
        let activity = self
            .timeline
            .pattern_activity(index)
            .ok_or("模式编号超出范围")?;
        let range = if let Some(r) = activity.range {
            let (first, first_count) = self.minute_target_with_count(r.first_second, index)?;
            let (last, last_count) = self.minute_target_with_count(r.last_second, index)?;
            Some(ActivityRange {
                first,
                first_count: first_count.to_string(),
                last,
                last_count: last_count.to_string(),
                peak: self.minute_target(r.peak_second, index)?,
                count: r.peak_count.to_string(),
            })
        } else {
            None
        };
        Ok(Activity {
            active_minutes: activity.active_buckets,
            untimed: activity.untimed.to_string(),
            range,
        })
    }
    pub fn pattern_neighbors(&self, index: usize, bucket: i64) -> Reply<Neighbors> {
        let neighbors = self
            .timeline
            .pattern_neighbors(index, bucket)
            .ok_or("该时间桶中没有此模式")?;
        let target = |start| -> Reply<NeighborTarget> {
            let (minute, count) = self.minute_target_with_count(start, index)?;
            Ok(NeighborTarget {
                minute,
                count: count.to_string(),
            })
        };
        Ok(Neighbors {
            previous: neighbors.previous_second.map(target).transpose()?,
            next: neighbors.next_second.map(target).transpose()?,
            count: neighbors.occurrences.to_string(),
            global_page: index / GROUP_ROWS,
        })
    }
    fn boundary(&self, at: u64) -> Reply<SourceBoundary> {
        let len = self.snapshot.len().get();
        if at == 0 || at == len {
            return Ok(SourceBoundary {
                offset: at,
                splits_line: false,
                splits_crlf: false,
            });
        }
        // A split scalar needs up to three bytes on either side. Keep
        // one more byte on the left for the adjusted cut's predecessor.
        let start = at.saturating_sub(4);
        let mut buf = [0u8; 7];
        let n = self.snapshot.read_at(ByteOffset::new(start), &mut buf)?;
        Ok(aligned_boundary(start, &buf[..n], (at - start) as usize))
    }
    pub fn source_at_byte(
        &self,
        index: usize,
        which: Sample,
        offset: &str,
    ) -> Reply<LocatedEvidence> {
        let len = self.snapshot.len().get();
        let offset = parse_offset(offset, len)?;
        let anchor = which.select(self.group(index)?).bytes.offset().get();
        let mut page = nominal_page(anchor, offset);
        let end = source_window(anchor, page, len)?.end;
        // A valid UTF-8 scalar can move at most the last three bytes to the
        // following page. Only those offsets need an extra boundary probe.
        if end < len && end - offset <= 3 && offset >= self.boundary(end)?.offset {
            page += 1;
        }
        Ok(LocatedEvidence {
            page,
            evidence: self.evidence(index, which, page)?,
        })
    }
    pub fn evidence(&self, index: usize, which: Sample, page: i64) -> Reply<Evidence> {
        let group = self.group(index)?;
        let sample = which.select(group);
        let (sample_minute, sample_minute_count) = sample
            .timestamp
            .parsed
            .map(|time| self.minute_target_with_count(self.timeline.bucket_start(time)?, index))
            .transpose()?
            .unzip();
        let len = self.snapshot.len().get();
        let anchor = sample.bytes.offset().get();
        let sample_end = sample.bytes.end().get();
        let window = source_window(anchor, page, len)?;
        let left = self.boundary(window.start)?;
        let right = self.boundary(window.end)?;
        let (start, end) = (left.offset, right.offset);
        let selected_start = anchor.clamp(start, end);
        let selected_end = sample_end.clamp(start, end);
        let mut logger_span = None;
        let mut message_span = None;
        let mut class_spans = Vec::new();
        if matches!(which, Sample::First) {
            // Only the representative owns the header field and class coordinates.
            let clip = |range: ByteRange| {
                let from = range.offset().get().max(selected_start);
                let to = range.end().get().min(selected_end);
                (from < to).then(|| PageSpan {
                    start: (from - start) as usize,
                    end: (to - start) as usize,
                })
            };
            let (logger, message) = group.representative.preview_fields();
            logger_span = logger.and_then(clip);
            message_span = message.and_then(clip);
            let (_, primary, cause) = group.representative.exception_fields();
            for (kind, range) in [(ClassKind::Primary, primary), (ClassKind::Cause, cause)] {
                if let Some(PageSpan { start, end }) = range.and_then(clip) {
                    class_spans.push(ClassSpan { kind, start, end });
                }
            }
        }
        let mut bytes = vec![0; (end - start) as usize];
        self.snapshot.read_at(ByteOffset::new(start), &mut bytes)?;
        let (invalid_utf8, invalid_utf8_starts, direction_control) = text_notices(&bytes);
        Ok(Evidence {
            start: start.to_string(),
            continues_previous_line: left.splits_line,
            continues_next_line: right.splits_line,
            starts_with_split_crlf: left.splits_crlf,
            ends_with_split_crlf: right.splits_crlf,
            invalid_utf8,
            invalid_utf8_starts,
            direction_control,
            bytes,
            sample_start: anchor.to_string(),
            sample_end: sample_end.to_string(),
            selected_start: (selected_start - start) as usize,
            selected_end: (selected_end - start) as usize,
            logger_span,
            message_span,
            class_spans,
            sample_end_page: sample_end_page(sample.bytes.length().get()),
            sample_minute,
            sample_minute_count: sample_minute_count.map(|count| count.to_string()),
            sample_time: sample.timestamp.parsed.map(sample_time),
            first_line: (sample.lines.start().get() + 1).to_string(),
            last_line: sample.lines.end().get().to_string(),
            previous: start > 0,
            next: end < len,
        })
    }
}

struct SourceBoundary {
    offset: u64,
    splits_line: bool,
    splits_crlf: bool,
}

fn aligned_boundary(start: u64, bytes: &[u8], split: usize) -> SourceBoundary {
    let mut cut = split;
    for i in split.saturating_sub(3)..split {
        let width = match bytes[i] {
            0xc2..=0xdf => 2,
            0xe0..=0xef => 3,
            0xf0..=0xf4 => 4,
            _ => continue,
        };
        if i + width > split
            && i + width <= bytes.len()
            && std::str::from_utf8(&bytes[i..i + width]).is_ok()
        {
            cut = i;
            break;
        }
    }
    SourceBoundary {
        offset: start + cut as u64,
        splits_line: cut > 0 && !completes_line_terminator(bytes[cut - 1]),
        splits_crlf: cut > 0
            && cut < bytes.len()
            && bytes[cut - 1] == b'\r'
            && completes_line_terminator(bytes[cut]),
    }
}

// Unicode 17 PropList.txt, Bidi_Control.
fn is_direction_control(ch: char) -> bool {
    matches!(
        ch,
        '\u{061c}' | '\u{200e}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'
    )
}

// Match hiddenCharacters in direction.ts. Space and Tab have separate run labels.
fn is_preview_special(ch: char) -> bool {
    (!matches!(ch, ' ' | '\t') && (ch.is_control() || ch.is_whitespace()))
        || matches!(
            ch,
            '\u{ad}' | '\u{200b}' | '\u{2060}'..='\u{2064}' | '\u{feff}'
        )
}

fn preview_controls(
    bytes: &[u8],
    mut start: u64,
) -> (Option<PreviewControl>, Option<PreviewControl>) {
    let mut direction = None;
    let mut special = None;
    for chunk in bytes.utf8_chunks() {
        let valid = chunk.valid();
        for (offset, ch) in valid.char_indices() {
            let target = if direction.is_none() && is_direction_control(ch) {
                &mut direction
            } else if special.is_none() && is_preview_special(ch) {
                &mut special
            } else {
                continue;
            };
            *target = Some(PreviewControl {
                offset: (start + offset as u64).to_string(),
                code_point: u32::from(ch),
            });
            if direction.is_some() && special.is_some() {
                return (direction, special);
            }
        }
        // Advance within the checked field range by original bytes, including malformed ones.
        start += (valid.len() + chunk.invalid().len()) as u64;
    }
    (direction, special)
}

// Use byte indices in the adjusted page. A lossy string would shift offsets
// after malformed sequences, which can occur on either side of a control.
fn text_notices(bytes: &[u8]) -> (Option<usize>, Vec<u32>, Option<DirectionControl>) {
    // Allocate on the second occurrence. Each word represents 32 bytes in
    // the adjusted page, with the earliest byte at bit 0.
    let record = |words: &mut Vec<u32>, first: usize, index: usize| {
        if words.is_empty() {
            words.resize(bytes.len().div_ceil(32), 0);
            words[first / 32] |= 1 << (first % 32);
        }
        words[index / 32] |= 1 << (index % 32);
    };
    let mut invalid: Option<usize> = None;
    let mut starts = Vec::new();
    let mut direction: Option<DirectionControl> = None;
    let mut start = 0;
    for chunk in bytes.utf8_chunks() {
        let valid = chunk.valid();
        if !valid.is_ascii() {
            for (offset, ch) in valid.char_indices() {
                if !is_direction_control(ch) {
                    continue;
                }
                let index = start + offset;
                if let Some(control) = &mut direction {
                    record(&mut control.starts, control.index, index);
                } else {
                    direction = Some(DirectionControl {
                        index,
                        code_point: u32::from(ch),
                        starts: Vec::new(),
                    });
                }
            }
        }
        start += valid.len();
        if !chunk.invalid().is_empty() {
            if let Some(first) = invalid {
                record(&mut starts, first, start);
            } else {
                invalid = Some(start);
            }
            start += chunk.invalid().len();
        }
    }
    (invalid, starts, direction)
}

// Preserve the header's wall clock. The separate timeline target may use UTC.
fn sample_time(time: ParsedTimestamp) -> String {
    let local = time.local();
    let zone = match time.timezone() {
        TimestampTimezone::UnspecifiedTimezone => String::new(),
        TimestampTimezone::ExplicitOffset { seconds } => {
            let sign = if seconds < 0 { '-' } else { '+' };
            let minutes = seconds.unsigned_abs() / 60;
            format!(" UTC{sign}{:02}:{:02}", minutes / 60, minutes % 60)
        }
    };
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02}.{:0width$}{zone}",
        local.year,
        local.month,
        local.day,
        local.hour,
        local.minute,
        local.second,
        time.fractional_value(),
        width = usize::from(time.fractional_precision()),
    )
}

fn sample_end_page(length: u64) -> u64 {
    // The last included byte determines the nominal page, even if UTF-8 shifts its start.
    length.saturating_sub(1) / CHUNK
}

fn class_pages(first: ByteRange, class: ByteRange) -> Reply<(u64, u64)> {
    if class.offset() < first.offset() || class.end() > first.end() || class.is_empty() {
        return Err("异常类超出首样本范围".into());
    }
    // ASCII class bytes cannot move across a UTF-8 page adjustment.
    let page = (class.offset().get() - first.offset().get()) / CHUNK;
    let end = sample_end_page(class.end().get() - first.offset().get());
    Ok((page, end))
}

fn parse_offset(input: &str, len: u64) -> Reply<u64> {
    if input.len() > 20
        || (input.len() > 1 && input.starts_with('0'))
        || !input.bytes().all(|b| b.is_ascii_digit())
    {
        return Err("请输入有效的十进制字节偏移".into());
    }
    input
        .parse::<u64>()
        .ok()
        .filter(|&offset| offset < len)
        .ok_or_else(|| "字节偏移超出文件范围".into())
}

fn nominal_page(anchor: u64, offset: u64) -> i64 {
    // Floor division puts the preceding byte on page -1. Even a full u64
    // distance needs at most 2^51 pages, exact in both i64 and JavaScript.
    (i128::from(offset) - i128::from(anchor)).div_euclid(i128::from(CHUNK)) as i64
}

fn source_window(anchor: u64, page: i64, len: u64) -> Reply<std::ops::Range<u64>> {
    let nominal = i128::from(anchor) + i128::from(page) * i128::from(CHUNK);
    let upper = nominal + i128::from(CHUNK);
    if upper <= 0 || nominal >= i128::from(len) {
        return Err("已到原文边界".into());
    }
    Ok(nominal.max(0) as u64..upper.min(i128::from(len)) as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_continuation_uses_the_aligned_cut_at_both_coordinate_extremes() {
        for split in 1..=3 {
            let first = aligned_boundary(0, "🙂".as_bytes(), split);
            assert_eq!(first.offset, 0);
            assert!(!first.splits_line);
            assert!(!first.splits_crlf);
        }
        let start = u64::MAX - 5;
        for (text, splits) in [("\n🙂", false), ("\r🙂", true)] {
            let last = aligned_boundary(start, text.as_bytes(), 4);
            assert_eq!(last.offset, u64::MAX - 4);
            assert_eq!(last.splits_line, splits);
            assert!(!last.splits_crlf);
        }
    }

    #[test]
    fn preview_controls_preserve_large_offsets_across_malformed_chunks() {
        let (direction, special) =
            preview_controls(b"\xff\xe2\x82!\xe2\x80\xae\x80\0", (1 << 53) + 1);
        let direction = direction.unwrap();
        assert_eq!(direction.offset, "9007199254740997");
        assert_eq!(direction.code_point, 0x202e);
        let special = special.unwrap();
        assert_eq!(special.offset, "9007199254741001");
        assert_eq!(special.code_point, 0);
    }

    #[test]
    fn preview_specials_cover_the_90_displayed_code_points() {
        for code in (0..=8)
            .chain(10..=31)
            .chain(127..=159)
            .chain([0xa0, 0xad, 0x1680])
            .chain(0x2000..=0x200b)
            .chain([0x2028, 0x2029, 0x202f, 0x205f])
            .chain(0x2060..=0x2064)
            .chain([0x3000, 0xfeff])
        {
            let text = format!(" \t{}!\x1b", char::from_u32(code).unwrap());
            let bytes = [b"\xff\xe2\x82", text.as_bytes()].concat();
            let (direction, special) = preview_controls(&bytes, 1 << 53);
            assert!(direction.is_none());
            let special = special.unwrap();
            assert_eq!(special.offset, "9007199254740997");
            assert_eq!(special.code_point, code);
        }
    }

    #[test]
    fn logger_ranges_omit_absent_or_empty_fields_and_preserve_large_offsets() {
        let at = ByteOffset::new((1_u64 << 53) + 1);
        let range = |len| Some(ByteRange::new(at, ByteLength::new(len)).unwrap());
        assert!(preview_range(None, LOGGER_PREVIEW_BYTES).is_none());
        assert!(preview_range(range(0), LOGGER_PREVIEW_BYTES).is_none());
        let field = preview_range(range(97), LOGGER_PREVIEW_BYTES).unwrap();
        assert_eq!(field.start, "9007199254740993");
        assert_eq!(field.end, "9007199254741090");
        assert!(field.truncated);
    }

    #[test]
    fn mixed_notice_bitmaps_are_disjoint_and_bounded_on_dense_pages() {
        let mut bytes = "\u{061c}".repeat(4096).into_bytes();
        bytes.extend_from_slice(b"\xff\x80\xff");
        let (first, invalid, control) = text_notices(&bytes);
        let control = control.unwrap();
        assert_eq!(control.index, 0);
        assert_eq!(first, Some(8192));
        assert_eq!(invalid.len(), 257);
        assert_eq!(control.starts.len(), 257);
        assert!(invalid[..256].iter().all(|&word| word == 0));
        assert_eq!(invalid[256], 7);
        assert!(
            control.starts[..256]
                .iter()
                .all(|&word| word == 0x5555_5555)
        );
        assert_eq!(control.starts[256], 0);
        let json = tauri::ipc::InvokeError::from((invalid, control.starts)).0;
        assert!(json.to_string().len() < 6144);
    }

    #[test]
    fn invalid_sequence_starts_use_chunk_boundaries_and_bounded_words() {
        let mut bytes = vec![0xff];
        bytes.extend_from_slice("\u{fffd}\u{061c}界".as_bytes());
        bytes.resize(31, b'-');
        bytes.extend_from_slice(b"\x80\xff\xf0\x9fX\xe2\x82");
        let (first, starts, control) = text_notices(&bytes);
        assert_eq!(first, Some(0));
        assert_eq!(control.unwrap().index, 4);
        // Offsets 33 and 36 each start a single malformed two-byte chunk.
        assert_eq!(starts, [0x8000_0001, 0b1_0011]);

        let worst = vec![0xff; CHUNK as usize + 3];
        let (first, starts, control) = text_notices(&worst);
        assert_eq!(first, Some(0));
        assert!(control.is_none());
        assert_eq!(starts.len(), 257);
        assert!(starts[..256].iter().all(|&word| word == u32::MAX));
        assert_eq!(starts[256], 7);
        assert!(tauri::ipc::InvokeError::from(starts).0.to_string().len() < 3072);
    }

    #[test]
    fn frequent_pattern_pages_use_local_positions_and_exact_counts() {
        let target = MostFrequent::from(FrequentPattern {
            group_index: 2 * GROUP_ROWS,
            position: GROUP_ROWS,
            occurrences: (1_u64 << 53) + 1,
            tied: true,
        });
        assert_eq!(target.page, 1);
        assert_eq!(target.count, "9007199254740993");
    }

    #[test]
    fn untimed_series_preserve_exact_decimal_counts() {
        let series = UntimedSeries::from(SeriesCounts {
            warn: (1_u64 << 53) + 1,
            error: u64::MAX - (1_u64 << 53) - 1,
            pattern_events: u64::MAX,
        });
        let value = tauri::ipc::InvokeError::from(series).0;
        assert_eq!(value["warn"], "9007199254740993");
        assert_eq!(value["error"], "18437736874454810622");
        assert_eq!(value["patterns"], "18446744073709551615");
    }

    #[test]
    fn peak_pages_follow_occupied_rows_and_keep_exact_counts() {
        let peak = Peak::from(SeriesPeak {
            bucket_index: TIME_ROWS,
            start_second: 86_400,
            count: (1_u64 << 53) + 1,
        });
        assert_eq!(peak.page, 1);
        assert_eq!(peak.count, "9007199254740993");
    }

    #[test]
    fn sample_end_pages_are_exact_even_for_u64_lengths() {
        assert_eq!(sample_end_page(2 * CHUNK), 1);
        assert_eq!(sample_end_page((1_u64 << 53) + 1), 1_u64 << 40);
        assert_eq!(sample_end_page(u64::MAX), (1_u64 << 51) - 1);
    }

    #[test]
    fn class_pages_keep_exact_relative_offsets_up_to_u64_max() {
        let first = ByteRange::new(CHUNK.into(), (u64::MAX - CHUNK).into()).unwrap();
        let class = ByteRange::new((u64::MAX - CHUNK).into(), CHUNK.into()).unwrap();
        assert_eq!(
            class_pages(first, class).unwrap(),
            ((1_u64 << 51) - 3, (1_u64 << 51) - 2)
        );
    }

    #[test]
    fn byte_pages_are_exact_for_the_full_file_offset_range() {
        let last = u64::MAX - 1;
        for (anchor, offset, expected) in [
            (0, last, (1_i64 << 51) - 1),
            (last, 0, -(1_i64 << 51)),
            (last, last - 1, -1),
            (last, last - CHUNK, -1),
            (last, last - CHUNK - 1, -2),
            ((1_u64 << 53) + 1, 1_u64 << 53, -1),
            (1_u64 << 32, (1_u64 << 32) + CHUNK, 1),
        ] {
            assert_eq!(parse_offset(&offset.to_string(), u64::MAX).unwrap(), offset);
            assert_eq!(nominal_page(anchor, offset), expected);
            assert!(
                source_window(anchor, expected, u64::MAX)
                    .unwrap()
                    .contains(&offset)
            );
        }
        assert!(parse_offset("0", 0).is_err());
        assert!(parse_offset(&u64::MAX.to_string(), u64::MAX).is_err());
    }

    #[test]
    fn evidence_windows_preserve_offsets_beyond_javascript_integer_precision() {
        let anchor = (1_u64 << 53) + 1;
        assert_eq!(
            source_window(anchor, -1, u64::MAX).unwrap(),
            anchor - CHUNK..anchor
        );
        assert_eq!(
            source_window(anchor, 1, anchor + CHUNK + 3).unwrap(),
            anchor + CHUNK..anchor + CHUNK + 3
        );
        assert!(source_window(anchor, i64::MIN, u64::MAX).is_err());
    }
}

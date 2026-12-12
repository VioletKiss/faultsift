use faultsift_file_access::{ByteRange, SnapshotGeneration};
use faultsift_line_access::{LineDescriptor, LineRange};

/// Frozen grammars, selected explicitly; these do not track framework defaults.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum JavaLogProfile {
    SpringBootModern,
    SpringBootClassic,
    LogbackDateThreadLevelLogger,
    Log4j2DateThreadLevelLogger,
}

impl JavaLogProfile {
    pub(crate) const fn is_spring(self) -> bool {
        matches!(self, Self::SpringBootModern | Self::SpringBootClassic)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LogLevel {
    Trace,
    Debug,
    Info,
    Warn,
    Error,
    Fatal,
}

/// A source range is retained even if its semantic interpretation fails.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct LocatedParsedField<T> {
    pub source: ByteRange,
    pub parsed: Option<T>,
}

/// Local Gregorian components; there is no implicit timezone interpretation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct LocalDateTimeParts {
    pub year: u16,
    pub month: u8,
    pub day: u8,
    pub hour: u8,
    pub minute: u8,
    pub second: u8,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TimestampTimezone {
    ExplicitOffset { seconds: i32 },
    UnspecifiedTimezone,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct AbsoluteInstant {
    pub unix_seconds: i64,
    pub nanosecond: u32,
}

/// Validated values produced by the selected profile. Original precision stays
/// separate from nanoseconds. Layout is neither a wire nor persistence format.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ParsedTimestamp {
    pub(crate) local: LocalDateTimeParts,
    pub(crate) fractional_value: u32,
    pub(crate) fractional_precision: u8,
    pub(crate) timezone: TimestampTimezone,
}

impl ParsedTimestamp {
    pub const fn local(self) -> LocalDateTimeParts {
        self.local
    }
    pub const fn fractional_value(self) -> u32 {
        self.fractional_value
    }
    pub const fn fractional_precision(self) -> u8 {
        self.fractional_precision
    }
    pub const fn timezone(self) -> TimestampTimezone {
        self.timezone
    }
}

/// Finite semantic failures, never dynamic diagnostic strings. Opaque bracket
/// slots have no semantic restrictions and therefore need no error bits.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct HeaderFieldErrors(u8);

impl HeaderFieldErrors {
    pub const TIMESTAMP: Self = Self(1);
    pub const LEVEL: Self = Self(2);
    pub const PROCESS_ID: Self = Self(4);
    pub const LOGGER: Self = Self(8);

    pub const fn is_empty(self) -> bool {
        self.0 == 0
    }
    pub const fn contains(self, error: Self) -> bool {
        self.0 & error.0 == error.0
    }
    pub const fn bits(self) -> u8 {
        self.0
    }
    pub(crate) fn insert(&mut self, error: Self) {
        self.0 |= error.0;
    }
}

/// Raw evidence coverage is distinct from header semantic content. All ranges
/// inherit their owning header/event generation; bytes are never normalized.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct MessageSource {
    pub header_content_range: ByteRange,
    pub continuation_line_range: LineRange,
    pub evidence_byte_range: ByteRange,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct HeaderMetadata {
    pub header_line: LineDescriptor,
    pub timestamp: LocatedParsedField<ParsedTimestamp>,
    /// Semantic token only, excluding valid alignment padding. For an invalid
    /// token, retains the full five-byte slot, since no valid token was located.
    pub level: LocatedParsedField<LogLevel>,
    pub context: Option<ByteRange>,
    pub process_id: Option<ByteRange>,
    pub application: Option<ByteRange>,
    pub thread: Option<ByteRange>,
    /// Spring ranges exclude trailing ASCII-space padding, including when
    /// malformed. Other profiles retain the complete opaque logger field.
    pub logger: Option<ByteRange>,
    pub message: MessageSource,
    pub field_errors: HeaderFieldErrors,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum JavaLogEventClassification {
    Parsed,
    MalformedHeader,
    Fallback,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ExceptionStatus {
    #[default]
    None,
    Recognized,
    Partial,
}

/// Fixed evidence flags; malformed or isolated syntax makes status Partial.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct ExceptionFlags {
    pub isolated_syntax: bool,
    pub malformed_syntax: bool,
    pub additional_blocks: bool,
}

/// Coordinate-only summary of the first strict primary block. Block ranges
/// include physical terminators; class/message/frame ranges contain content
/// only (frame ranges include indentation). Later blocks retain only a count.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct ExceptionSummary {
    pub status: ExceptionStatus,
    pub primary_block_lines: Option<LineRange>,
    pub primary_block_bytes: Option<ByteRange>,
    pub primary_class: Option<ByteRange>,
    pub primary_message: Option<ByteRange>,
    pub primary_first_frame: Option<ByteRange>,
    pub deepest_primary_cause_class: Option<ByteRange>,
    pub deepest_primary_cause_message: Option<ByteRange>,
    pub deepest_primary_cause_first_frame: Option<ByteRange>,
    pub recognized_frame_count: u64,
    pub primary_cause_count: u64,
    pub suppressed_section_count: u64,
    pub omission_marker_count: u64,
    pub additional_exception_block_count: u64,
    pub flags: ExceptionFlags,
}

/// Fixed-size domain schema for a finalized logical event.
/// Public Rust layout is not a persistence or IPC contract.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct JavaLogEvent {
    pub profile: JavaLogProfile,
    pub generation: SnapshotGeneration,
    pub classification: JavaLogEventClassification,
    pub line_range: LineRange,
    pub physical_range: ByteRange,
    pub header: Option<HeaderMetadata>,
    pub exception: ExceptionSummary,
}

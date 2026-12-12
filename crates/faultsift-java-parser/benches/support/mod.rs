pub mod fixture;

use std::{convert::Infallible, hint::black_box, io, sync::Arc};

use faultsift_file_access::{ByteLength, ByteRange, FileSnapshot};
use faultsift_java_parser::{
    ExceptionSummary, HeaderFieldErrors, JavaLogEvent, JavaLogEventClassification, JavaLogParser,
};
use faultsift_line_access::{LineRange, PhysicalLineCursor, ScanOptions};

use fixture::{Case, Fixture};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CursorTotals {
    pub lines: u64,
    pub physical: u64,
    pub content: u64,
    pub checksum: u64,
}

impl Default for CursorTotals {
    fn default() -> Self {
        Self {
            lines: 0,
            physical: 0,
            content: 0,
            checksum: 0xcbf29ce484222325,
        }
    }
}

impl CursorTotals {
    fn add_content(&mut self, bytes: &[u8]) {
        self.content += bytes.len() as u64;
        for &byte in bytes {
            self.checksum = (self.checksum ^ u64::from(byte)).wrapping_mul(0x100000001b3);
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct EventRecord {
    classification: JavaLogEventClassification,
    physical: ByteRange,
    lines: LineRange,
    message: Option<ByteRange>,
    errors: HeaderFieldErrors,
    exception: ExceptionSummary,
}

impl From<JavaLogEvent> for EventRecord {
    fn from(event: JavaLogEvent) -> Self {
        Self {
            classification: event.classification,
            physical: event.physical_range,
            lines: event.line_range,
            message: event.header.map(|h| h.message.header_content_range),
            errors: event.header.map(|h| h.field_errors).unwrap_or_default(),
            exception: event.exception,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct ParserTotals {
    pub physical: u64,
    pub lines: u64,
    pub events: u64,
    pub frames: u64,
    pub checksum: u64,
}
impl ParserTotals {
    fn add(&mut self, record: &EventRecord) {
        self.events += 1;
        self.physical += record.physical.length().get();
        self.lines += record.lines.end().get() - record.lines.start().get();
        self.frames += record.exception.recognized_frame_count;
        // Ordered coordinate digest. Preflight checks all other metadata exactly.
        for v in [
            record.physical.offset().get(),
            record.physical.end().get(),
            record.lines.start().get(),
            record.lines.end().get(),
            record.message.map(|r| r.offset().get()).unwrap_or(u64::MAX),
            record
                .exception
                .primary_class
                .map(|r| r.offset().get())
                .unwrap_or(u64::MAX),
        ] {
            self.checksum = self
                .checksum
                .rotate_left(11)
                .wrapping_add(v)
                .wrapping_mul(0x100000001b3);
        }
    }
}

fn cursor(snapshot: &Arc<FileSnapshot>, chunk: u64) -> PhysicalLineCursor {
    PhysicalLineCursor::new(
        Arc::clone(snapshot),
        ScanOptions::new(ByteLength::new(chunk)).unwrap(),
    )
    .unwrap()
}

pub fn scan_cursor(snapshot: &Arc<FileSnapshot>, chunk: u64) -> CursorTotals {
    let mut cursor = cursor(snapshot, chunk);
    let mut result = CursorTotals::default();
    while let Some(line) = cursor
        .visit_next_line(|chunk| {
            result.add_content(chunk.bytes());
            Ok::<(), Infallible>(())
        })
        .unwrap()
    {
        result.physical += line.physical_range().length().get();
        result.lines += 1;
    }
    result
}

pub fn scan_parser(snapshot: &Arc<FileSnapshot>, case: Case, chunk: u64) -> ParserTotals {
    let mut parser = JavaLogParser::new(case.profile, cursor(snapshot, chunk));
    let mut result = ParserTotals::default();
    while let Some(event) = parser.next_event().unwrap() {
        black_box(&event);
        result.add(&EventRecord::from(event));
    }
    result
}

pub fn verify(
    fixture: &Fixture,
    snapshot: &Arc<FileSnapshot>,
    case: Case,
    chunk: u64,
) -> ParserTotals {
    assert_eq!(fixture.expected.physical, snapshot.len().get());
    assert_eq!(scan_cursor(snapshot, chunk), fixture.expected);
    let mut parser = JavaLogParser::new(case.profile, cursor(snapshot, chunk));
    let mut expected = ParserTotals::default();
    // Replay the writer's event boundaries into a sink, checking one finalized
    // event at a time. Neither expected nor observed events accumulate.
    let replay = fixture::generate(case, io::sink(), |record| {
        let event = parser
            .next_event()
            .unwrap()
            .expect("expected another event");
        assert_eq!(event.profile, case.profile);
        assert_eq!(event.generation, snapshot.generation());
        assert_eq!(EventRecord::from(event), record);
        expected.add(&record);
    })
    .unwrap();
    assert!(parser.next_event().unwrap().is_none());
    assert_eq!(replay, fixture.expected);
    assert_eq!(expected.lines, replay.lines);
    assert_eq!(expected.physical, replay.physical);
    expected
}

pub fn identity(case: Case, snapshot: &FileSnapshot, chunk: u64) -> String {
    format!(
        "fs013-v1/{:?}/{:?}/units={}/bytes={}/seed={:016x}/chunk={chunk}/backend={:?}/fallback={:?}/warm/median5",
        case.profile,
        case.family,
        case.units(),
        snapshot.len().get(),
        case.seed,
        snapshot.diagnostics().backend(),
        snapshot.diagnostics().mapping_fallback_reason()
    )
}

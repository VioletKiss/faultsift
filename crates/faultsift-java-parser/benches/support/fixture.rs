use std::fs::OpenOptions;
use std::io::{self, BufWriter, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

use faultsift_file_access::{ByteLength, ByteOffset, ByteRange};
use faultsift_java_parser::{
    ExceptionStatus, ExceptionSummary, HeaderFieldErrors, JavaLogEventClassification as Class,
    JavaLogProfile as Profile,
};
use faultsift_line_access::{LineNumber, LineRange};

use super::{CursorTotals, EventRecord};

pub const SEED: u64 = 0x4653_3031_335f_4a50;
pub const PROFILES: [Profile; 4] = [
    Profile::SpringBootModern,
    Profile::SpringBootClassic,
    Profile::LogbackDateThreadLevelLogger,
    Profile::Log4j2DateThreadLevelLogger,
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Family {
    Headers,
    Continuations,
    Stack,
    Malformed,
    Damaged,
    HugeLine,
    HugeEvent,
    Fallback,
    Arbitrary,
}

pub const FAMILIES: [Family; 9] = [
    Family::Headers,
    Family::Continuations,
    Family::Stack,
    Family::Malformed,
    Family::Damaged,
    Family::HugeLine,
    Family::HugeEvent,
    Family::Fallback,
    Family::Arbitrary,
];

#[derive(Clone, Copy, Debug)]
pub struct Case {
    pub profile: Profile,
    pub family: Family,
    pub seed: u64,
    units: u32,
}

impl Case {
    pub fn new(profile: Profile, family: Family, seed: u64, units: u32) -> Self {
        assert!((1..=65_536).contains(&units));
        Self {
            profile,
            family,
            seed,
            units,
        }
    }
    pub fn units(self) -> u32 {
        self.units
    }
}

pub fn parse_units(value: &str) -> Result<u32, &'static str> {
    value
        .parse::<u32>()
        .ok()
        .filter(|v| (1..=65_536).contains(v))
        .ok_or("FS013_UNITS must be a decimal integer between 1 and 65536")
}

pub struct Fixture {
    pub path: PathBuf,
    pub expected: CursorTotals,
}

impl Fixture {
    pub fn create(case: Case) -> Self {
        static ID: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-fs013-{}-{}.log",
            std::process::id(),
            ID.fetch_add(1, Ordering::Relaxed)
        ));
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .unwrap();
        let mut fixture = Self {
            path,
            expected: CursorTotals::default(),
        };
        let mut writer = BufWriter::new(file);
        fixture.expected = generate(case, &mut writer, |_| {}).unwrap();
        writer.flush().unwrap();
        fixture
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        std::fs::remove_file(&self.path).expect("release fixture after snapshots");
    }
}

pub fn bytes(start: u64, end: u64) -> ByteRange {
    ByteRange::new(
        ByteOffset::new(start),
        ByteLength::new(end.checked_sub(start).unwrap()),
    )
    .unwrap()
}

fn lines(start: u64, end: u64) -> LineRange {
    LineRange::new(LineNumber::new(start), LineNumber::new(end)).unwrap()
}

// Position is measured from writes. The oracle never locates fields by parsing its output.
struct Writer<W> {
    out: W,
    tally: CursorTotals,
}
impl<W: Write> Writer<W> {
    fn pos(&self) -> u64 {
        self.tally.physical
    }
    fn content(&mut self, data: &[u8]) -> io::Result<ByteRange> {
        let start = self.pos();
        self.out.write_all(data)?;
        self.tally.add_content(data);
        self.tally.physical += data.len() as u64;
        Ok(bytes(start, self.pos()))
    }
    fn end_line(&mut self) -> io::Result<()> {
        let term: &[u8] = if self.tally.lines.is_multiple_of(4) {
            b"\r\n"
        } else {
            b"\n"
        };
        self.out.write_all(term)?;
        self.tally.physical += term.len() as u64;
        self.tally.lines += 1;
        Ok(())
    }
    fn line(&mut self, data: &[u8]) -> io::Result<ByteRange> {
        let range = self.content(data)?;
        self.end_line()?;
        Ok(range)
    }
}

fn prefix(case: Case) -> Vec<u8> {
    let level = if case.family == Family::Malformed {
        "BROKE"
    } else {
        "ERROR"
    };
    let mut header = match case.profile {
        Profile::SpringBootModern => format!(
            "2026-09-03T10:15:20.123Z {level} [ctx] 123 --- [app] [main] {:40} : ",
            "com.example.Service"
        ),
        Profile::SpringBootClassic => format!(
            "2026-09-03 10:15:20.123 {level} 123 --- [main] {:40} : ",
            "com.example.Service"
        ),
        Profile::LogbackDateThreadLevelLogger => {
            format!("2026-09-03 10:15:20,123 [main] {level} com.example.Service - ")
        }
        Profile::Log4j2DateThreadLevelLogger => {
            format!("2026-09-03 10:15:20.123 [main] {level} com.example.Service - ")
        }
    }
    .into_bytes();
    if case.family == Family::Arbitrary {
        let thread = header.windows(4).position(|s| s == b"main").unwrap();
        header[thread..thread + 2].copy_from_slice(b"\xff\0");
    }
    header
}

fn stack<W: Write>(writer: &mut Writer<W>, extra_frames: u32) -> io::Result<ExceptionSummary> {
    let line_start = writer.tally.lines;
    let class = writer.content(b"app.Problem")?;
    writer.content(b": ")?;
    let message = writer.line(b"failure")?;
    let frame = writer.line(b"\tat app.Service.run(Service.java:19)")?;
    for _ in 0..extra_frames {
        writer.line(b"\tat app.Work.work(Work.java:31)")?;
    }
    writer.content(b"Caused by: ")?;
    let cause = writer.line(b"app.Cause")?;
    let cause_frame = writer.line(b"\tat app.Store.get(Store.java:9)")?;
    writer.line(b"\tSuppressed: app.Hidden")?;
    writer.line(b"\t\tat app.Other.run(Other.java:7)")?;
    writer.line(b"\t... 2 more")?;
    Ok(ExceptionSummary {
        status: ExceptionStatus::Recognized,
        primary_block_lines: Some(lines(line_start, writer.tally.lines)),
        primary_block_bytes: Some(bytes(class.offset().get(), writer.pos())),
        primary_class: Some(class),
        primary_message: Some(message),
        primary_first_frame: Some(frame),
        deepest_primary_cause_class: Some(cause),
        deepest_primary_cause_first_frame: Some(cause_frame),
        recognized_frame_count: u64::from(extra_frames) + 3,
        primary_cause_count: 1,
        suppressed_section_count: 1,
        omission_marker_count: 1,
        ..Default::default()
    })
}

pub fn generate(
    case: Case,
    out: impl Write,
    mut event: impl FnMut(EventRecord),
) -> io::Result<CursorTotals> {
    let mut w = Writer {
        out,
        tally: CursorTotals::default(),
    };
    let prefix = prefix(case);
    let single = matches!(
        case.family,
        Family::HugeLine | Family::HugeEvent | Family::Fallback
    );
    let events = if single { 1 } else { case.units };
    let mut state = case.seed;
    for _ in 0..events {
        let start = w.pos();
        let line_start = w.tally.lines;
        // Fixed-length payload; seed changes the bytes without changing the shape.
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
        let message = format!("request={state:016x}");
        let mut summary = ExceptionSummary::default();
        let mut header = None;
        if case.family == Family::Fallback {
            for _ in 0..case.units {
                w.line(b"unstructured output from service")?;
            }
        } else {
            w.content(&prefix)?;
            let message_start = w.pos();
            w.content(message.as_bytes())?;
            if case.family == Family::Arbitrary {
                w.content(b"\xff\0")?;
                let mut extra = state.to_le_bytes();
                for b in &mut extra {
                    if matches!(*b, b'\r' | b'\n') {
                        *b = 0x80;
                    }
                }
                w.content(&extra)?;
            }
            if case.family == Family::HugeLine {
                for _ in 0..case.units {
                    w.content(&[b'x'; 1024])?;
                }
            }
            header = Some(bytes(message_start, w.pos()));
            w.end_line()?;
            match case.family {
                Family::Continuations => {
                    for _ in 0..12 {
                        w.line(b"continuation text for a request")?;
                    }
                }
                Family::Stack => summary = stack(&mut w, 0)?,
                Family::HugeEvent => summary = stack(&mut w, case.units * 16)?,
                Family::Damaged => {
                    // A missing first timestamp byte destroys the frozen shell.
                    for _ in 0..4 {
                        w.content(&prefix[1..])?;
                        w.line(message.as_bytes())?;
                    }
                }
                Family::Arbitrary => {
                    w.line(b"opaque \0\xff\x80 evidence")?;
                }
                _ => {}
            }
        }
        let classification = match case.family {
            Family::Fallback => Class::Fallback,
            Family::Malformed => Class::MalformedHeader,
            _ => Class::Parsed,
        };
        event(EventRecord {
            classification,
            physical: bytes(start, w.pos()),
            lines: lines(line_start, w.tally.lines),
            message: header,
            errors: if case.family == Family::Malformed {
                HeaderFieldErrors::LEVEL
            } else {
                HeaderFieldErrors::default()
            },
            exception: summary,
        });
    }
    Ok(w.tally)
}

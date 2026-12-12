use std::{
    fs::{self, File, OpenOptions},
    io::{BufWriter, Write},
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

use faultsift_file_access::{
    ByteLength, FileAccessError, FileAccessOptions, FileSnapshot, SnapshotValidation, StaleReason,
};
use faultsift_java_parser::*;
use faultsift_line_access::{LineAccessError, PhysicalLineCursor, ScanOptions};

const PROFILES: [JavaLogProfile; 4] = [
    JavaLogProfile::SpringBootModern,
    JavaLogProfile::SpringBootClassic,
    JavaLogProfile::LogbackDateThreadLevelLogger,
    JavaLogProfile::Log4j2DateThreadLevelLogger,
];

struct Fixture(PathBuf);
impl Fixture {
    fn streamed(write: impl FnOnce(&mut BufWriter<File>)) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-java-events-{}-{}.log",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let mut writer = BufWriter::new(
            OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)
                .unwrap(),
        );
        write(&mut writer);
        writer.flush().unwrap();
        Self(path)
    }
    fn bytes(bytes: &[u8]) -> Self {
        Self::streamed(|writer| writer.write_all(bytes).unwrap())
    }
    fn snapshot(&self) -> Arc<FileSnapshot> {
        Arc::new(
            FileSnapshot::open(
                &self.0,
                FileAccessOptions::new(ByteLength::new(64)).unwrap(),
            )
            .unwrap(),
        )
    }
    fn writer(&self) -> File {
        OpenOptions::new().write(true).open(&self.0).unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        fs::remove_file(&self.0).unwrap();
    }
}

fn parser(snapshot: Arc<FileSnapshot>, profile: JavaLogProfile, chunk: u64) -> JavaLogParser {
    JavaLogParser::new(
        profile,
        PhysicalLineCursor::new(snapshot, ScanOptions::new(ByteLength::new(chunk)).unwrap())
            .unwrap(),
    )
}

fn header(profile: JavaLogProfile, level: &str, message: &str) -> Vec<u8> {
    match profile {
        JavaLogProfile::SpringBootModern => format!(
            "2026-09-03T10:15:20.123Z {level:>5} [] 1 --- [] [] {:40} : {message}",
            "Logger"
        )
        .into_bytes(),
        JavaLogProfile::SpringBootClassic => format!(
            "2026-09-03 10:15:20.123 {level:>5} 1 --- [] {:40} : {message}",
            "Logger"
        )
        .into_bytes(),
        JavaLogProfile::LogbackDateThreadLevelLogger => {
            format!("2026-09-03 10:15:20,123 [] {level:<5} Logger - {message}").into_bytes()
        }
        JavaLogProfile::Log4j2DateThreadLevelLogger => {
            format!("2026-09-03 10:15:20.123 [] {level:<5} Logger - {message}").into_bytes()
        }
    }
}

fn collect(mut parser: JavaLogParser) -> Vec<JavaLogEvent> {
    let mut events = Vec::new();
    while let Some(event) = parser.next_event().unwrap() {
        events.push(event);
    }
    assert_eq!(parser.state(), ParserState::Exhausted);
    for _ in 0..2 {
        assert_eq!(
            parser
                .next_event_with_control(|| panic!("terminal control"))
                .unwrap(),
            None
        );
    }
    events
}

#[test]
fn boundaries_fallback_and_all_coordinates_are_chunk_independent() {
    for profile in PROFILES {
        let prefix = b"startup\r\n\n\xff\0\n";
        let first = header(profile, "ERROR", "first");
        let mut bytes = prefix.to_vec();
        bytes.extend_from_slice(&first);
        bytes.extend_from_slice(b"\r\njava.lang.Error: failure\n\tat A.m(A.java:1)\r\nCaused by: x\n\tSuppressed: y\n\t... 2 more\n\n\xff\0\n");
        let malformed_start = bytes.len() as u64;
        let malformed = header(profile, "ABCDE", "");
        bytes.extend_from_slice(&malformed);
        bytes.extend_from_slice(b"\noutput\n");
        let last_start = bytes.len() as u64;
        bytes.extend_from_slice(&header(profile, "WARN", "last"));
        let fixture = Fixture::bytes(&bytes);
        let snapshot = fixture.snapshot();
        let expected = collect(parser(Arc::clone(&snapshot), profile, 4096));
        assert_eq!(expected.len(), 4);
        for chunk in [1, 2, 7, 31, 64] {
            assert_eq!(
                collect(parser(Arc::clone(&snapshot), profile, chunk)),
                expected
            );
        }
        for (i, (classification, start_line, end_line, start_byte, end_byte)) in [
            (
                JavaLogEventClassification::Fallback,
                0,
                3,
                0,
                prefix.len() as u64,
            ),
            (
                JavaLogEventClassification::Parsed,
                3,
                11,
                prefix.len() as u64,
                malformed_start,
            ),
            (
                JavaLogEventClassification::MalformedHeader,
                11,
                13,
                malformed_start,
                last_start,
            ),
            (
                JavaLogEventClassification::Parsed,
                13,
                14,
                last_start,
                bytes.len() as u64,
            ),
        ]
        .into_iter()
        .enumerate()
        {
            let event = expected[i];
            assert_eq!(event.profile, profile);
            assert_eq!(event.generation, snapshot.generation());
            assert_eq!(event.classification, classification);
            assert_eq!(event.line_range.start().get(), start_line);
            assert_eq!(event.line_range.end().get(), end_line);
            assert_eq!(event.physical_range.offset().get(), start_byte);
            assert_eq!(event.physical_range.end().get(), end_byte);
            if i < 2 {
                assert_eq!(event.exception.status, ExceptionStatus::Recognized);
            } else if i == 2 {
                assert_eq!(event.exception.status, ExceptionStatus::Recognized);
                assert_eq!(
                    event.exception.primary_block_lines.unwrap().start().get(),
                    12
                );
            } else {
                assert_eq!(event.exception, ExceptionSummary::default());
            }
            if let Some(header) = event.header {
                let message = header.message;
                assert_eq!(header.header_line.line_number().get(), start_line);
                assert_eq!(
                    message.continuation_line_range.start().get(),
                    start_line + 1
                );
                assert_eq!(message.continuation_line_range.end().get(), end_line);
                assert_eq!(
                    message.evidence_byte_range.offset(),
                    message.header_content_range.offset()
                );
                assert_eq!(message.evidence_byte_range.end().get(), end_byte);
                assert_eq!(
                    message.header_content_range.end(),
                    header.header_line.content_range().end()
                );
                let content = &bytes[message.header_content_range.offset().get() as usize
                    ..message.header_content_range.end().get() as usize];
                assert_eq!(content, [b"".as_slice(), b"first", b"", b"last"][i]);
            } else {
                assert_eq!(i, 0);
            }
        }
    }
}

#[test]
fn framing_damage_is_continuation_while_semantic_damage_splits() {
    for profile in PROFILES {
        let mut bytes = header(profile, "INFO", "start");
        bytes.push(b'\n');
        let mut damaged_lines = Vec::new();
        let valid = header(profile, "ERROR", "damaged");
        for (i, byte) in valid.iter().enumerate() {
            if matches!(byte, b'[' | b']' | b':' | b'-' | b' ') {
                let mut damaged = valid.clone();
                damaged[i] = b'?';
                // Restrict mutations to known framing, excluding opaque fields
                // and semantic timestamp/level/logger bytes.
                if matches!(byte, b'[' | b']')
                    || i == 10
                    || valid.get(i..i + 3) == Some(b" : ")
                    || valid.get(i..i + 3) == Some(b" - ")
                    || valid.get(i..i + 4) == Some(b"--- ")
                {
                    damaged_lines.push(damaged);
                }
            }
        }
        for line in &damaged_lines {
            bytes.extend_from_slice(line);
            bytes.push(b'\n');
        }
        bytes.extend_from_slice(&header(profile, "ABCDE", "bad level"));
        bytes.push(b'\n');
        bytes.extend_from_slice(&header(profile, "ERROR", "end"));
        let fixture = Fixture::bytes(&bytes);
        let events = collect(parser(fixture.snapshot(), profile, 1));
        assert_eq!(events.len(), 3);
        assert_eq!(
            events[0].line_range.end().get(),
            1 + damaged_lines.len() as u64
        );
        assert_eq!(
            events[1].classification,
            JavaLogEventClassification::MalformedHeader
        );
    }
}

#[test]
fn empty_files_and_fallback_preserve_physical_evidence() {
    for bytes in [
        b"".as_slice(),
        b"\n",
        b"\r\n",
        b"raw",
        b"\xff\0\r\n\nlast\r",
    ] {
        let fixture = Fixture::bytes(bytes);
        let events = collect(parser(fixture.snapshot(), PROFILES[0], 1));
        if bytes.is_empty() {
            assert!(events.is_empty());
            continue;
        }
        assert_eq!(events.len(), 1);
        let event = events[0];
        assert_eq!(event.classification, JavaLogEventClassification::Fallback);
        assert_eq!(event.header, None);
        assert_eq!(event.physical_range.offset().get(), 0);
        assert_eq!(event.physical_range.end().get(), bytes.len() as u64);
        assert_eq!(
            event.line_range.end().get(),
            if bytes.ends_with(b"last\r") { 3 } else { 1 }
        );
    }
}

#[test]
fn empty_semantic_message_is_distinct_from_raw_evidence() {
    for profile in PROFILES {
        for terminator in [b"".as_slice(), b"\n", b"\r\n"] {
            let mut bytes = header(profile, "INFO", "");
            bytes.extend_from_slice(terminator);
            let fixture = Fixture::bytes(&bytes);
            let event = collect(parser(fixture.snapshot(), profile, 1))[0];
            let message = event.header.unwrap().message;
            assert!(message.header_content_range.is_empty());
            assert!(message.continuation_line_range.is_empty());
            assert_eq!(
                message.evidence_byte_range.length().get(),
                terminator.len() as u64
            );
        }
    }
}

#[test]
fn emission_waits_for_complete_next_header_and_keeps_one_lookahead() {
    let profile = PROFILES[0];
    let first = header(profile, "ERROR", "first");
    let second = header(profile, "INFO", "second");
    let third = header(profile, "WARN", "third");
    let bytes = [first.as_slice(), b"\nbody\n", &second, b"\nnext\n", &third].concat();
    let fixture = Fixture::bytes(&bytes);
    let mut parser = parser(fixture.snapshot(), profile, 1);
    let mut checks = 0;
    let event = parser
        .next_event_with_control(|| {
            checks += 1;
            ParserControl::Continue
        })
        .unwrap()
        .unwrap();
    assert_eq!(checks, first.len() + 4 + second.len());
    assert_eq!(event.line_range.end().get(), 2);
    assert_eq!(parser.state(), ParserState::Active);
    checks = 0;
    let event = parser
        .next_event_with_control(|| {
            checks += 1;
            ParserControl::Continue
        })
        .unwrap()
        .unwrap();
    assert_eq!(checks, 4 + third.len());
    assert_eq!(event.line_range.start().get(), 2);
    assert_eq!(event.line_range.end().get(), 4);
    assert!(parser.next_event().unwrap().is_some());
    assert_eq!(parser.state(), ParserState::Exhausted);
}

#[test]
fn cancellation_in_next_header_does_not_finalize_previous_event() {
    let profile = PROFILES[0];
    let first = header(profile, "ERROR", "first");
    let bytes = [first.as_slice(), b"\n", &header(profile, "INFO", "next")].concat();
    let fixture = Fixture::bytes(&bytes);
    let mut parser = parser(fixture.snapshot(), profile, 1);
    let mut checks = 0;
    assert!(matches!(
        parser.next_event_with_control(|| {
            checks += 1;
            if checks > first.len() + 10 {
                ParserControl::Cancel
            } else {
                ParserControl::Continue
            }
        }),
        Err(JavaParserError::Cancelled)
    ));
    assert_cancelled(&mut parser);
}

fn assert_cancelled(parser: &mut JavaLogParser) {
    assert_eq!(parser.state(), ParserState::Cancelled);
    for _ in 0..2 {
        assert!(matches!(
            parser.next_event_with_control(|| panic!("terminal control")),
            Err(JavaParserError::Cancelled)
        ));
    }
}

#[test]
fn every_content_chunk_and_content_free_line_checks_control() {
    for bytes in [b"abc\n\n\r\nxyz".as_slice(), b"\n\r\n\n"] {
        let fixture = Fixture::bytes(bytes);
        let expected = if bytes[0] == b'a' { 8 } else { 3 };
        for cancel_at in 1..=expected {
            let mut parser = parser(fixture.snapshot(), PROFILES[0], 1);
            let mut checks = 0;
            assert!(matches!(
                parser.next_event_with_control(|| {
                    checks += 1;
                    if checks == cancel_at {
                        ParserControl::Cancel
                    } else {
                        ParserControl::Continue
                    }
                }),
                Err(JavaParserError::Cancelled)
            ));
            assert_eq!(checks, cancel_at);
            assert_cancelled(&mut parser);
        }
    }
}

#[test]
fn huge_events_and_whole_file_fallback_stream_without_retaining_lines() {
    for recognized in [false, true] {
        let profile = PROFILES[1];
        let first = header(profile, "ERROR", "huge");
        let fixture = Fixture::streamed(|writer| {
            if recognized {
                writer.write_all(&first).unwrap();
                writer.write_all(b"\n").unwrap();
            }
            for _ in 0..1024 {
                writer.write_all(&[b'x'; 4096]).unwrap();
            }
            writer.write_all(b"\r\n").unwrap();
            for _ in 0..256 {
                writer.write_all(&[b'\n'; 8192]).unwrap();
            }
            writer.write_all(b"final").unwrap();
        });
        let snapshot = fixture.snapshot();
        let length = snapshot.len();
        let mut parser = parser(snapshot, profile, 4096);
        // Functional stress coverage, not an allocator/RSS measurement. The
        // memory bound is established by inspecting the fixed parser fields,
        // local classifier/current event, and Line Access's fixed scan buffer.
        let event = parser.next_event().unwrap().unwrap();
        assert_eq!(
            event.line_range.end().get(),
            2_097_154 + u64::from(recognized)
        );
        assert_eq!(event.physical_range.length(), length);
        assert_eq!(event.header.is_some(), recognized);
        assert_eq!(event.exception.status, ExceptionStatus::Recognized);
        assert_eq!(event.exception.additional_exception_block_count, 1);
        assert_eq!(event.exception.recognized_frame_count, 0);
        assert!(parser.next_event().unwrap().is_none());
        // Repeat with early cancellation inside the huge physical line.
        let mut parser = self::parser(fixture.snapshot(), profile, 4096);
        let mut checks = 0;
        assert!(matches!(
            parser.next_event_with_control(|| {
                checks += 1;
                if checks == 8 {
                    ParserControl::Cancel
                } else {
                    ParserControl::Continue
                }
            }),
            Err(JavaParserError::Cancelled)
        ));
        assert_eq!(checks, 8);
        assert_cancelled(&mut parser);
    }
}

#[test]
fn stale_lookahead_and_read_failure_discard_only_unfinished_event() {
    for validate in [false, true] {
        let profile = PROFILES[0];
        let bytes = [
            header(profile, "INFO", "first"),
            b"\n".to_vec(),
            header(profile, "ERROR", "second"),
            b"\nbody\n".to_vec(),
        ]
        .concat();
        let fixture = Fixture::bytes(&bytes);
        let writer = fixture.writer();
        let snapshot = fixture.snapshot();
        let mut parser = parser(
            Arc::clone(&snapshot),
            profile,
            if validate { 4096 } else { 1 },
        );
        let earlier = parser.next_event().unwrap().unwrap();
        writer.set_len(0).unwrap();
        if validate {
            assert_eq!(
                snapshot.validate().unwrap(),
                SnapshotValidation::Stale(StaleReason::Truncated)
            );
        }
        let error = parser.next_event().unwrap_err();
        assert!(matches!(
            error,
            JavaParserError::LineAccess(LineAccessError::FileAccess(
                FileAccessError::StaleSnapshot { .. } | FileAccessError::UnexpectedEof { .. }
            ))
        ));
        assert_eq!(parser.state(), ParserState::Failed);
        assert_eq!(earlier.line_range.end().get(), 1);
        assert_eq!(earlier.generation, snapshot.generation());
        assert!(matches!(
            parser.next_event_with_control(|| panic!("terminal control")),
            Err(JavaParserError::Failed)
        ));
    }
}

#[test]
fn stale_transition_inside_control_cannot_return_a_buffered_final_event() {
    for bytes in [b"raw".as_slice(), b"\n"] {
        let fixture = Fixture::bytes(bytes);
        let writer = fixture.writer();
        let snapshot = fixture.snapshot();
        let mut parser = parser(Arc::clone(&snapshot), PROFILES[0], 4096);
        assert!(matches!(
            parser.next_event_with_control(|| {
                writer.set_len(0).unwrap();
                snapshot.validate().unwrap();
                ParserControl::Continue
            }),
            Err(JavaParserError::LineAccess(_))
        ));
        assert_eq!(parser.state(), ParserState::Failed);
    }
}

#[test]
fn equal_and_backwards_timestamps_keep_source_order() {
    for profile in PROFILES {
        let mut bytes = Vec::new();
        for day in [3, 3, 2] {
            let mut line = header(profile, "INFO", "event");
            line[9] = b'0' + day;
            bytes.extend_from_slice(&line);
            bytes.push(b'\n');
        }
        let fixture = Fixture::bytes(&bytes);
        let events = collect(parser(fixture.snapshot(), profile, 7));
        for (i, event) in events.iter().enumerate() {
            assert_eq!(event.line_range.start().get(), i as u64);
            assert_eq!(
                event.header.unwrap().timestamp.parsed.unwrap().local().day,
                [3, 3, 2][i]
            );
        }
    }
}

#[test]
fn consumed_cursor_is_a_terminal_invariant_failure() {
    let fixture = Fixture::bytes(b"first\nsecond");
    let mut cursor = PhysicalLineCursor::new(
        fixture.snapshot(),
        ScanOptions::new(ByteLength::new(8)).unwrap(),
    )
    .unwrap();
    cursor.visit_next_line(|_| Ok::<(), ()>(())).unwrap();
    let mut parser = JavaLogParser::new(PROFILES[0], cursor);
    assert!(matches!(
        parser.next_event(),
        Err(JavaParserError::InvariantViolation)
    ));
    assert_eq!(parser.state(), ParserState::Failed);
    assert!(matches!(parser.next_event(), Err(JavaParserError::Failed)));
}

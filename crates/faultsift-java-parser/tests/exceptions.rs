use std::{
    fs::{self, File, OpenOptions},
    io::{BufWriter, Write},
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

use faultsift_file_access::{ByteLength, ByteRange, FileAccessOptions, FileSnapshot};
use faultsift_java_parser::*;
use faultsift_line_access::{PhysicalLineCursor, ScanOptions};

struct Fixture(PathBuf);
impl Fixture {
    fn streamed(write: impl FnOnce(&mut BufWriter<File>)) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-exceptions-{}-{}.log",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let mut out = BufWriter::new(
            OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)
                .unwrap(),
        );
        write(&mut out);
        out.flush().unwrap();
        Self(path)
    }
    fn bytes(bytes: &[u8]) -> Self {
        Self::streamed(|out| out.write_all(bytes).unwrap())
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

fn fallback(bytes: &[u8]) -> ExceptionSummary {
    let fixture = Fixture::bytes(bytes);
    parser(fixture.snapshot(), JavaLogProfile::SpringBootClassic, 1)
        .next_event()
        .unwrap()
        .unwrap()
        .exception
}

fn located(bytes: &[u8], range: Option<ByteRange>) -> &[u8] {
    let range = range.unwrap();
    &bytes[range.offset().get() as usize..range.end().get() as usize]
}

#[test]
fn strict_class_and_message_grammar_preserves_exact_ranges() {
    for class in [
        b"java.lang.Throwable".as_slice(),
        b"com.example.Problem",
        b"Outer$Inner",
        b"Plain",
        b"_.$012",
    ] {
        for message in [
            None,
            Some(b"".as_slice()),
            Some(b"\xff\0: arbitrary bytes\r".as_slice()),
        ] {
            let mut bytes = class.to_vec();
            if let Some(message) = message {
                bytes.extend_from_slice(b": ");
                bytes.extend_from_slice(message);
            }
            let summary = fallback(&bytes);
            assert_eq!(summary.status, ExceptionStatus::Recognized);
            assert_eq!(located(&bytes, summary.primary_class), class);
            assert_eq!(summary.primary_class.unwrap().offset().get(), 0);
            assert_eq!(
                summary.primary_message.map(|r| located(&bytes, Some(r))),
                message
            );
            assert_eq!(
                summary.primary_block_bytes.unwrap().length().get(),
                bytes.len() as u64
            );
            assert_eq!(summary.primary_block_lines.unwrap().end().get(), 1);
            assert!(!summary.flags.malformed_syntax);
        }
    }
    for bytes in [
        b"bad class".as_slice(),
        b"Bad:missing-space",
        b": empty",
        b"\xffClass",
        b"Bad\0Class",
        b" Bad",
        b"Bad:",
        b"Bad:: message",
        b"Bad\tClass",
    ] {
        assert_eq!(fallback(bytes), ExceptionSummary::default(), "{bytes:?}");
    }
}

#[test]
fn exception_in_thread_is_strict_and_retains_only_throwable_coordinates() {
    for bytes in [
        b"Exception in thread \"main\" Problem".as_slice(),
        b"Exception in thread \"\xff\0\" Outer$Inner: ",
    ] {
        let summary = fallback(bytes);
        assert_eq!(summary.status, ExceptionStatus::Recognized);
        assert_eq!(
            summary.primary_class.unwrap().offset().get(),
            bytes.iter().rposition(|&b| b == b'"').unwrap() as u64 + 2
        );
        assert!(matches!(
            located(bytes, summary.primary_class),
            b"Problem" | b"Outer$Inner"
        ));
    }
    for bytes in [
        b"Exception in thread".as_slice(),
        b"Exception in thread main Problem",
        b"Exception in thread\"main\" Problem",
        b"Exception in thread \"main",
        b"Exception in thread \"main\"",
        b"Exception in thread \"main\" ",
        b"Exception in thread \"main\" Bad class",
        b"Exception in thread \"main\" Bad:message",
    ] {
        let summary = fallback(bytes);
        assert_eq!(summary.status, ExceptionStatus::Partial, "{bytes:?}");
        assert!(summary.flags.malformed_syntax);
        assert_eq!(summary.primary_class, None);
    }
}

#[test]
fn ownership_counters_and_coordinates_are_independent_of_chunk_boundaries() {
    let bytes = b"Problem: \xff\0\r\n\tat primary1\r\n  at primary2\nCaused by: Cause1: why\n\tat cause1\n\tSuppressed: Hidden\n\t\tat suppressed\n\tCaused by: Nested\n\t\tat nested\n\t... 0 more\nCaused by: Cause2: \n\tat deepest1\n\tat deepest2\n\t... 18446744073709551615 more";
    let fixture = Fixture::bytes(bytes);
    let snapshot = fixture.snapshot();
    let expected = parser(
        Arc::clone(&snapshot),
        JavaLogProfile::SpringBootClassic,
        4096,
    )
    .next_event()
    .unwrap()
    .unwrap();
    for chunk in 1..=bytes.len() as u64 {
        let mut parser = parser(
            Arc::clone(&snapshot),
            JavaLogProfile::SpringBootClassic,
            chunk,
        );
        assert_eq!(
            parser.next_event().unwrap(),
            Some(expected),
            "chunk {chunk}"
        );
        assert!(parser.next_event().unwrap().is_none());
    }
    let summary = expected.exception;
    assert_eq!(summary.status, ExceptionStatus::Recognized);
    assert_eq!(summary.flags, ExceptionFlags::default());
    assert_eq!(located(bytes, summary.primary_class), b"Problem");
    assert_eq!(located(bytes, summary.primary_message), b"\xff\0");
    assert_eq!(
        located(bytes, summary.primary_first_frame),
        b"\tat primary1"
    );
    assert_eq!(
        located(bytes, summary.deepest_primary_cause_class),
        b"Cause2"
    );
    assert_eq!(located(bytes, summary.deepest_primary_cause_message), b"");
    assert_eq!(
        located(bytes, summary.deepest_primary_cause_first_frame),
        b"\tat deepest1"
    );
    assert_eq!(summary.recognized_frame_count, 7);
    assert_eq!(summary.primary_cause_count, 2);
    assert_eq!(summary.suppressed_section_count, 1);
    assert_eq!(summary.omission_marker_count, 2);
    assert_eq!(summary.primary_block_lines.unwrap().start().get(), 0);
    assert_eq!(summary.primary_block_lines.unwrap().end().get(), 14);
    assert_eq!(
        summary.primary_block_bytes.unwrap(),
        expected.physical_range
    );
}

#[test]
fn nested_evidence_never_steals_representative_frames_or_deepest_cause() {
    let bytes = b"Primary\n\tSuppressed: Hidden\n\tat hidden\n\tCaused by: Nested\n\tat nested\nCaused by: Deep\n\tSuppressed: AlsoHidden\n\tat hidden2\n\tCaused by: DeeperNested\n\tat nested2\n";
    let summary = fallback(bytes);
    assert_eq!(summary.primary_first_frame, None);
    assert_eq!(located(bytes, summary.deepest_primary_cause_class), b"Deep");
    assert_eq!(summary.deepest_primary_cause_first_frame, None);
    assert_eq!(summary.recognized_frame_count, 4);
    assert_eq!(summary.primary_cause_count, 1);
    assert_eq!(summary.suppressed_section_count, 2);
    let summary = fallback(b"Primary\nCaused by: One\n\tat one\nCaused by: Two");
    assert_eq!(summary.deepest_primary_cause_first_frame, None);
    assert_eq!(summary.deepest_primary_cause_message, None);
}

#[test]
fn omission_validation_counts_lines_and_marks_malformed_evidence() {
    for marker in [
        b"\t... 0 more".as_slice(),
        b"  ... 18446744073709551615 more",
        b"\t... 000000 more",
    ] {
        let bytes = [b"Primary\n".as_slice(), marker].concat();
        let summary = fallback(&bytes);
        assert_eq!(summary.status, ExceptionStatus::Recognized);
        assert_eq!(summary.omission_marker_count, 1);
    }
    for marker in [
        b"\t... 18446744073709551616 more".as_slice(),
        b"\t... x more",
        b"\t... -1 more",
        b"\t... 1",
        b"\t... 1 more!",
        b"\t... 1  more",
        b"\t...",
        b"\t... ",
        b"\t... 1 More",
    ] {
        let bytes = [b"Primary\n".as_slice(), marker].concat();
        let summary = fallback(&bytes);
        assert_eq!(summary.status, ExceptionStatus::Partial, "{marker:?}");
        assert!(summary.flags.malformed_syntax);
        assert_eq!(summary.omission_marker_count, 0);
    }
}

#[test]
fn ordinary_words_sharing_a_marker_prefix_close_the_block() {
    for line in [
        b"\tattachment".as_slice(),
        b"\tattempting",
        b"Exception in threadpool",
    ] {
        assert_eq!(fallback(line), ExceptionSummary::default());
        let bytes = [b"Primary\n".as_slice(), line, b"\n\tat orphan"].concat();
        let summary = fallback(&bytes);
        assert_eq!(summary.primary_block_lines.unwrap().end().get(), 1);
        assert!(summary.flags.isolated_syntax);
        assert!(!summary.flags.malformed_syntax);
        assert_eq!(summary.recognized_frame_count, 0);
    }
}

#[test]
fn malformed_frames_and_omissions_preserve_the_known_owner() {
    for marker in [
        b"\t... x more".as_slice(),
        b"\t... 2 more!",
        b"\t...",
        b"\tat\tbody",
    ] {
        let bytes = [
            b"Primary\n".as_slice(),
            marker,
            b"\n\tat first\nCaused by: Deep\n",
            marker,
            b"\n\tat deep",
        ]
        .concat();
        let summary = fallback(&bytes);
        assert_eq!(summary.status, ExceptionStatus::Partial);
        assert!(summary.flags.malformed_syntax);
        assert_eq!(summary.omission_marker_count, 0);
        assert_eq!(summary.recognized_frame_count, 2);
        assert_eq!(located(&bytes, summary.primary_first_frame), b"\tat first");
        assert_eq!(
            located(&bytes, summary.deepest_primary_cause_first_frame),
            b"\tat deep"
        );
    }
}

#[test]
fn opaque_message_and_frame_bodies_preserve_every_non_newline_byte() {
    let opaque: Vec<_> = (0..=u8::MAX).filter(|&byte| byte != b'\n').collect();
    let bytes = [b"Type: ".as_slice(), &opaque, b"\n\tat ", &opaque].concat();
    let fixture = Fixture::bytes(&bytes);
    let snapshot = fixture.snapshot();
    for chunk in [1, 2, 3, 7, 64, 257] {
        let event = parser(
            Arc::clone(&snapshot),
            JavaLogProfile::SpringBootClassic,
            chunk,
        )
        .next_event()
        .unwrap()
        .unwrap();
        assert_eq!(event.exception.status, ExceptionStatus::Recognized);
        assert_eq!(located(&bytes, event.exception.primary_message), opaque);
        assert_eq!(
            located(&bytes, event.exception.primary_first_frame),
            [b"\tat ".as_slice(), &opaque].concat()
        );
        assert_eq!(event.exception.recognized_frame_count, 1);
    }
}

#[test]
fn indentation_and_literal_spelling_are_strict() {
    for bytes in [
        b"ordinary output".as_slice(),
        b"at frame",
        b" Caused By: Type",
        b" Suppressed : Type",
        b" ... 1 More",
        b" \x0bat frame",
        b"Caused By: Type",
    ] {
        let summary = fallback(bytes);
        // An exact omission prefix with an invalid suffix is partial evidence.
        if bytes == b" ... 1 More" {
            assert_eq!(summary.status, ExceptionStatus::Partial);
            assert!(summary.flags.malformed_syntax);
        } else {
            assert_eq!(summary, ExceptionSummary::default(), "{bytes:?}");
        }
    }
}

#[test]
fn ordinary_lines_close_blocks_and_later_blocks_keep_only_count_and_flag() {
    for separator in [b"\n".as_slice(), b"ordinary output\r\n", b""] {
        let first = b"Primary: first\n\tat first\n";
        let mut bytes = first.to_vec();
        bytes.extend_from_slice(separator);
        for _ in 0..100 {
            bytes.extend_from_slice(b"Other: later\n\tat ignored\nCaused by: Ignored\n\tSuppressed: Ignored\n\t... 3 more\n\t... invalid\n");
        }
        let mut expected = fallback(first);
        expected.additional_exception_block_count = 100;
        expected.flags.additional_blocks = true;
        assert_eq!(fallback(&bytes), expected);
    }
    let summary = fallback(b"Primary\n\tat first\n\n\tat isolated\n");
    assert_eq!(summary.status, ExceptionStatus::Partial);
    assert!(summary.flags.isolated_syntax);
    assert_eq!(summary.recognized_frame_count, 1);
    assert_eq!(summary.primary_block_lines.unwrap().end().get(), 2);
    let summary = fallback(b"Primary\nordinary output\nCaused by: Isolated\n");
    assert_eq!(summary.primary_cause_count, 0);
    assert_eq!(summary.deepest_primary_cause_class, None);
}

#[test]
fn isolated_and_malformed_syntax_never_fabricates_a_primary_block() {
    for line in [
        b"\tat opaque".as_slice(),
        b"Caused by: Cause",
        b"\tCaused by: Nested",
        b"\tSuppressed: Hidden",
        b"\t... 1 more",
    ] {
        let summary = fallback(line);
        assert_eq!(summary.status, ExceptionStatus::Partial);
        assert!(summary.flags.isolated_syntax);
        assert_eq!(summary.primary_class, None);
        assert_eq!(summary.primary_block_bytes, None);
        assert_eq!(summary.primary_cause_count, 0);
        assert_eq!(summary.recognized_frame_count, 0);
    }
    for line in [
        b"Caused by:".as_slice(),
        b"Caused by: ",
        b"Caused by: Bad class",
        b"\tSuppressed:Bad",
        b"\tat",
        b"\tat\tbody",
    ] {
        let summary = fallback(line);
        assert_eq!(summary.status, ExceptionStatus::Partial, "{line:?}");
        assert!(summary.flags.malformed_syntax);
        assert_eq!(summary.primary_class, None);
    }
    let summary = fallback(b"\tat isolated\nPrimary\nCaused by: Broken class\n\tat uncertain\nCaused by: Good\n\tat known\n");
    assert_eq!(summary.status, ExceptionStatus::Partial);
    assert!(summary.flags.isolated_syntax && summary.flags.malformed_syntax);
    assert_eq!(summary.primary_first_frame, None);
    assert_eq!(summary.recognized_frame_count, 2);
    assert_eq!(located(b"\tat isolated\nPrimary\nCaused by: Broken class\n\tat uncertain\nCaused by: Good\n\tat known\n", summary.deepest_primary_cause_first_frame), b"\tat known");
}

fn header(profile: JavaLogProfile, level: &str, message: &[u8]) -> Vec<u8> {
    let prefix = match profile {
        JavaLogProfile::SpringBootModern => format!(
            "2026-09-03T10:15:20.123Z {level:>5} [] 1 --- [] [] {:40} : ",
            "Logger"
        ),
        JavaLogProfile::SpringBootClassic => format!(
            "2026-09-03 10:15:20.123 {level:>5} 1 --- [] {:40} : ",
            "Logger"
        ),
        JavaLogProfile::LogbackDateThreadLevelLogger => {
            format!("2026-09-03 10:15:20,123 [] {level:<5} Logger - ")
        }
        JavaLogProfile::Log4j2DateThreadLevelLogger => {
            format!("2026-09-03 10:15:20.123 [] {level:<5} Logger - ")
        }
    };
    [prefix.as_bytes(), message].concat()
}

#[test]
fn header_messages_are_excluded_and_exception_syntax_never_splits_events() {
    for profile in [
        JavaLogProfile::SpringBootModern,
        JavaLogProfile::SpringBootClassic,
        JavaLogProfile::LogbackDateThreadLevelLogger,
        JavaLogProfile::Log4j2DateThreadLevelLogger,
    ] {
        for level in ["ERROR", "ABCDE"] {
            for line in [
                b"Problem: message".as_slice(),
                b"\tat isolated",
                b"Caused by: Cause",
                b"\tSuppressed: Hidden",
                b"\t... 2 more",
                b"\t... invalid",
            ] {
                let mut bytes = header(profile, level, line);
                bytes.push(b'\n');
                let fixture = Fixture::bytes(&bytes);
                let mut only_header = parser(fixture.snapshot(), profile, 1);
                assert_eq!(
                    only_header.next_event().unwrap().unwrap().exception,
                    ExceptionSummary::default()
                );
                bytes.extend_from_slice(line);
                bytes.extend_from_slice(b"\nordinary output\nOther\n\tat frame\n");
                let next_start = bytes.len() as u64;
                bytes.extend_from_slice(&header(profile, "INFO", b"next"));
                let fixture = Fixture::bytes(&bytes);
                let mut parser = parser(fixture.snapshot(), profile, 1);
                let event = parser.next_event().unwrap().unwrap();
                assert_eq!(event.physical_range.end().get(), next_start);
                assert_eq!(event.line_range.end().get(), 5);
                if line == b"Problem: message" {
                    assert_eq!(event.exception.status, ExceptionStatus::Recognized);
                    assert_eq!(
                        event.exception.primary_block_lines.unwrap().start().get(),
                        1
                    );
                    assert_eq!(event.exception.additional_exception_block_count, 1);
                } else {
                    assert_eq!(event.exception.status, ExceptionStatus::Partial);
                    assert_eq!(
                        event.exception.primary_block_lines.unwrap().start().get(),
                        3
                    );
                }
                assert!(
                    parser
                        .next_event()
                        .unwrap()
                        .unwrap()
                        .exception
                        .primary_class
                        .is_none()
                );
                assert!(parser.next_event().unwrap().is_none());
            }
        }
    }
}

#[test]
fn huge_thread_message_frames_and_cause_sequences_use_bounded_streamed_fixtures() {
    let fixture = Fixture::streamed(|out| {
        out.write_all(b"Exception in thread \"").unwrap();
        for _ in 0..1024 {
            out.write_all(&[b'x'; 1024]).unwrap();
        }
        out.write_all(b"\" Primary: ").unwrap();
        for _ in 0..1024 {
            out.write_all(&[0xff; 1024]).unwrap();
        }
        out.write_all(b"\r\n\tat ").unwrap();
        for _ in 0..1024 {
            out.write_all(&[0; 1024]).unwrap();
        }
        out.write_all(b"\n").unwrap();
        for _ in 0..100_000 {
            out.write_all(b"Caused by: Deep\n\tat deep\n\tSuppressed: Hidden\n\tat hidden\n\tCaused by: Nested\n\tat nested\n\t... 4 more\n").unwrap();
        }
    });
    let mut parser = parser(fixture.snapshot(), JavaLogProfile::SpringBootClassic, 127);
    let event = parser.next_event().unwrap().unwrap();
    let summary = event.exception;
    assert_eq!(summary.status, ExceptionStatus::Recognized);
    assert_eq!(summary.primary_class.unwrap().length().get(), 7);
    assert_eq!(summary.primary_message.unwrap().length().get(), 1024 * 1024);
    assert_eq!(
        summary.primary_first_frame.unwrap().length().get(),
        1024 * 1024 + 4
    );
    assert_eq!(summary.recognized_frame_count, 300_001);
    assert_eq!(summary.primary_cause_count, 100_000);
    assert_eq!(summary.suppressed_section_count, 100_000);
    assert_eq!(summary.omission_marker_count, 100_000);
    assert_eq!(summary.primary_block_bytes.unwrap(), event.physical_range);
    assert_eq!(event.line_range.end().get(), 700_002);
    assert!(parser.next_event().unwrap().is_none());
    // Functional/structural memory evidence; allocator/RSS benchmarks are FS-013.
}

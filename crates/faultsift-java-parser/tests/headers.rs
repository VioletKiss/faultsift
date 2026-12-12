use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

use faultsift_file_access::{ByteLength, ByteRange, FileAccessOptions, FileSnapshot};
use faultsift_java_parser::*;
use faultsift_line_access::{PhysicalLineCursor, ScanOptions};

const PROFILES: [JavaLogProfile; 4] = [
    JavaLogProfile::SpringBootModern,
    JavaLogProfile::SpringBootClassic,
    JavaLogProfile::LogbackDateThreadLevelLogger,
    JavaLogProfile::Log4j2DateThreadLevelLogger,
];

struct Fixture(PathBuf);
impl Fixture {
    fn streamed(write: impl FnOnce(&mut File)) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-java-header-{}-{}.log",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .unwrap();
        write(&mut file);
        file.flush().unwrap();
        Self(path)
    }
    fn bytes(bytes: &[u8]) -> Self {
        Self::streamed(|file| file.write_all(bytes).unwrap())
    }
    fn snapshot(&self) -> Arc<FileSnapshot> {
        Arc::new(FileSnapshot::open(&self.0, FileAccessOptions::default()).unwrap())
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        fs::remove_file(&self.0).unwrap();
    }
}

fn timestamp(profile: JavaLogProfile) -> &'static str {
    match profile {
        JavaLogProfile::SpringBootModern => "2026-09-03T10:15:20.123+08:00",
        JavaLogProfile::LogbackDateThreadLevelLogger => "2026-09-03 10:15:20,123",
        _ => "2026-09-03 10:15:20.123",
    }
}

fn line(profile: JavaLogProfile, level: &str, message: &str) -> Vec<u8> {
    let timestamp = timestamp(profile);
    match profile {
        JavaLogProfile::SpringBootModern => format!(
            "{timestamp} {level} [ctx] 123 --- [app] [main] {:40} : {message}",
            "com.example.Service"
        )
        .into_bytes(),
        JavaLogProfile::SpringBootClassic => format!(
            "{timestamp} {level} 123 --- [main] {:40} : {message}",
            "com.example.Service"
        )
        .into_bytes(),
        _ => format!("{timestamp} [main] {level} com.example.Service - {message}").into_bytes(),
    }
}

fn scan(
    snapshot: Arc<FileSnapshot>,
    profile: JavaLogProfile,
    chunk: u64,
) -> Vec<HeaderClassification> {
    let generation = snapshot.generation();
    let mut cursor =
        PhysicalLineCursor::new(snapshot, ScanOptions::new(ByteLength::new(chunk)).unwrap())
            .unwrap();
    let mut result = Vec::new();
    loop {
        let mut classifier = JavaHeaderClassifier::new(profile, generation);
        let Some(descriptor) = cursor
            .visit_next_line(|chunk| classifier.push(chunk))
            .unwrap()
        else {
            break;
        };
        result.push(classifier.finish(descriptor).unwrap());
    }
    result
}

fn header(classification: HeaderClassification) -> HeaderMetadata {
    match classification {
        HeaderClassification::Parsed(header) => header,
        other => panic!("expected parsed header, got {other:?}"),
    }
}
fn malformed(classification: HeaderClassification) -> HeaderMetadata {
    match classification {
        HeaderClassification::MalformedHeader(header) => header,
        other => panic!("expected malformed header, got {other:?}"),
    }
}
fn source(bytes: &[u8], range: ByteRange) -> &[u8] {
    &bytes[range.offset().get() as usize..range.end().get() as usize]
}
fn one(profile: JavaLogProfile, bytes: &[u8]) -> HeaderClassification {
    let fixture = Fixture::bytes(bytes);
    scan(fixture.snapshot(), profile, 1)[0]
}

#[test]
fn four_golden_headers_have_exact_fields_and_generation() {
    for profile in PROFILES {
        let slot = if matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        ) {
            " INFO"
        } else {
            "INFO "
        };
        let bytes = line(profile, slot, "hello");
        let fixture = Fixture::bytes(&bytes);
        let snapshot = fixture.snapshot();
        let parsed = header(scan(Arc::clone(&snapshot), profile, 7)[0]);
        assert_eq!(parsed.header_line.generation(), snapshot.generation());
        assert_eq!(parsed.header_line.line_number().get(), 0);
        assert_eq!(parsed.header_line.content_range().offset().get(), 0);
        assert_eq!(
            parsed.header_line.content_range().end().get(),
            bytes.len() as u64
        );
        assert_eq!(
            source(&bytes, parsed.timestamp.source),
            timestamp(profile).as_bytes()
        );
        assert_eq!(parsed.timestamp.source.offset().get(), 0);
        assert_eq!(parsed.level.parsed, Some(LogLevel::Info));
        assert_eq!(source(&bytes, parsed.level.source), b"INFO");
        assert_eq!(source(&bytes, parsed.thread.unwrap()), b"main");
        assert_eq!(
            source(&bytes, parsed.logger.unwrap()),
            b"com.example.Service"
        );
        assert_eq!(
            source(&bytes, parsed.message.header_content_range),
            b"hello"
        );
        assert_eq!(
            parsed.message.evidence_byte_range,
            parsed.message.header_content_range
        );
        assert_eq!(parsed.message.continuation_line_range.start().get(), 1);
        assert!(parsed.message.continuation_line_range.is_empty());
        assert!(parsed.field_errors.is_empty());
        let (level_start, thread_start, logger_start, message_start) = match profile {
            JavaLogProfile::SpringBootModern => (31, 57, 63, 106),
            JavaLogProfile::SpringBootClassic => (25, 39, 45, 88),
            _ => (31, 25, 37, 59),
        };
        assert_eq!(parsed.level.source.offset().get(), level_start);
        assert_eq!(parsed.thread.unwrap().offset().get(), thread_start);
        assert_eq!(parsed.logger.unwrap().offset().get(), logger_start);
        assert_eq!(
            parsed.message.header_content_range.offset().get(),
            message_start
        );
        if profile == JavaLogProfile::SpringBootModern {
            assert_eq!(source(&bytes, parsed.context.unwrap()), b"ctx");
            assert_eq!(source(&bytes, parsed.application.unwrap()), b"app");
        } else {
            assert_eq!(parsed.context, None);
            assert_eq!(parsed.application, None);
        }
        if matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        ) {
            assert_eq!(source(&bytes, parsed.process_id.unwrap()), b"123");
        } else {
            assert_eq!(parsed.process_id, None);
        }
    }
}

#[test]
fn profile_specific_levels_and_alignment_are_not_inferred_from_enum() {
    for profile in PROFILES {
        for (name, value) in [
            ("TRACE", LogLevel::Trace),
            ("DEBUG", LogLevel::Debug),
            ("INFO", LogLevel::Info),
            ("WARN", LogLevel::Warn),
            ("ERROR", LogLevel::Error),
            ("FATAL", LogLevel::Fatal),
        ] {
            let spring = matches!(
                profile,
                JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
            );
            let slot = if spring {
                format!("{name:>5}")
            } else {
                format!("{name:<5}")
            };
            let bytes = line(profile, &slot, "");
            if value == LogLevel::Fatal && profile != JavaLogProfile::Log4j2DateThreadLevelLogger {
                let parsed = malformed(one(profile, &bytes));
                assert_eq!(parsed.field_errors, HeaderFieldErrors::LEVEL);
                assert!(parsed.timestamp.parsed.is_some());
            } else {
                let parsed = header(one(profile, &bytes));
                assert_eq!(parsed.level.parsed, Some(value));
                assert_eq!(source(&bytes, parsed.level.source), name.as_bytes());
            }
        }
        for slot in ["ALL  ", "OFF  ", " FOOO", "ABCDE", "info ", "\tINFO"] {
            let parsed = malformed(one(profile, &line(profile, slot, "")));
            assert_eq!(parsed.field_errors, HeaderFieldErrors::LEVEL);
        }
        let wrong_padding = if matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        ) {
            "INFO "
        } else {
            " INFO"
        };
        assert_eq!(
            malformed(one(profile, &line(profile, wrong_padding, ""))).field_errors,
            HeaderFieldErrors::LEVEL
        );
    }
}

#[test]
fn field_failures_combine_without_destroying_other_values_or_ranges() {
    let profile = JavaLogProfile::SpringBootModern;
    let mut bytes = line(profile, "ABCDE", "evidence");
    bytes[5..7].copy_from_slice(b"13");
    let pid = bytes.windows(5).position(|w| w == b" 123 ").unwrap() + 1;
    bytes[pid + 1] = b'A';
    let logger = bytes
        .windows(19)
        .position(|w| w == b"com.example.Service")
        .unwrap();
    bytes[logger + 3] = b'\t';
    let parsed = malformed(one(profile, &bytes));
    assert_eq!(
        parsed.field_errors.bits(),
        HeaderFieldErrors::TIMESTAMP.bits()
            | HeaderFieldErrors::LEVEL.bits()
            | HeaderFieldErrors::PROCESS_ID.bits()
            | HeaderFieldErrors::LOGGER.bits()
    );
    assert_eq!(parsed.timestamp.parsed, None);
    assert_eq!(parsed.level.parsed, None);
    assert_eq!(source(&bytes, parsed.process_id.unwrap()), b"1A3");
    assert_eq!(
        source(&bytes, parsed.message.header_content_range),
        b"evidence"
    );

    let mut bytes = line(profile, "ERROR", "");
    bytes[pid] = b'+';
    let parsed = malformed(one(profile, &bytes));
    assert_eq!(parsed.field_errors, HeaderFieldErrors::PROCESS_ID);
    assert_eq!(parsed.level.parsed, Some(LogLevel::Error));
    assert!(parsed.timestamp.parsed.is_some());
}

#[test]
fn complete_invalid_logger_columns_are_semantic_failures() {
    let profile = JavaLogProfile::SpringBootClassic;
    for logger in [
        b"                                        ".as_slice(),
        b"a b                                     ",
        b"a\t                                      ",
        b"\xff                                       ",
    ] {
        assert_eq!(logger.len(), 40);
        let mut bytes = b"2026-09-03 10:15:20.123 ERROR 1 --- [] ".to_vec();
        bytes.extend_from_slice(logger);
        bytes.extend_from_slice(b" : ");
        let parsed = malformed(one(profile, &bytes));
        assert_eq!(parsed.field_errors, HeaderFieldErrors::LOGGER);
        assert_eq!(
            source(&bytes, parsed.logger.unwrap()).last(),
            logger.iter().rfind(|&&b| b != b' ')
        );
    }
}

#[test]
fn framing_damage_is_non_header_instead_of_semantic_recovery() {
    for profile in PROFILES {
        let bytes = line(profile, "ERROR", "message");
        let mut mutations = Vec::new();
        for index in [4, 7, 10, 13, 16, 19] {
            let mut damaged = bytes.clone();
            damaged[index] = b'?';
            mutations.push(damaged);
        }
        // Remove each bracket and exact field separator; no fuzzy resynchronization.
        for (index, byte) in bytes.iter().enumerate() {
            if matches!(byte, b'[' | b']') {
                let mut damaged = bytes.clone();
                damaged.remove(index);
                mutations.push(damaged);
            }
        }
        let spring = matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        );
        let separator = if spring {
            b" : ".as_slice()
        } else {
            b" - ".as_slice()
        };
        let sep = bytes.windows(3).position(|w| w == separator).unwrap();
        for index in sep..sep + 3 {
            let mut damaged = bytes.clone();
            damaged.remove(index);
            mutations.push(damaged);
        }
        let ts_end = timestamp(profile).len();
        let mut damaged = bytes.clone();
        damaged.remove(ts_end);
        mutations.push(damaged);
        let mut damaged = bytes.clone();
        damaged.insert(ts_end, b' ');
        mutations.push(damaged);
        if spring {
            let sep = bytes.windows(3).position(|w| w == b"---").unwrap();
            let mut damaged = bytes.clone();
            damaged[sep] = b'=';
            mutations.push(damaged);
            let logger = bytes
                .windows(19)
                .position(|w| w == b"com.example.Service")
                .unwrap();
            let mut damaged = bytes.clone();
            damaged.remove(logger);
            mutations.push(damaged);
            let mut damaged = bytes.clone();
            damaged.insert(logger, b' ');
            mutations.push(damaged);
        }
        let fixture = Fixture::streamed(|file| {
            for mutation in &mutations {
                file.write_all(mutation).unwrap();
                file.write_all(b"\n").unwrap();
            }
        });
        for (index, actual) in scan(fixture.snapshot(), profile, 1).into_iter().enumerate() {
            assert_eq!(
                actual,
                HeaderClassification::NonHeader,
                "{profile:?}, mutation {index}: {:?}",
                String::from_utf8_lossy(&mutations[index])
            );
        }
    }
}

#[test]
fn arbitrary_opaque_bytes_and_empty_slots_are_preserved() {
    for profile in PROFILES {
        let slot = if matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        ) {
            " WARN"
        } else {
            "WARN "
        };
        let mut bytes = line(profile, slot, "");
        let main = bytes.windows(4).position(|w| w == b"main").unwrap();
        bytes.splice(main..main + 4, [0xff, 0, b' ', 0x80]);
        bytes.extend_from_slice(&[0xff, 0, b' ', 0x80]);
        if !matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        ) {
            let logger = bytes
                .windows(19)
                .position(|w| w == b"com.example.Service")
                .unwrap();
            bytes[logger] = 0xff;
            bytes[logger + 1] = 0;
        }
        let parsed = header(one(profile, &bytes));
        assert_eq!(
            source(&bytes, parsed.thread.unwrap()),
            &[0xff, 0, b' ', 0x80]
        );
        assert_eq!(
            source(&bytes, parsed.message.header_content_range),
            &[0xff, 0, b' ', 0x80]
        );
        let empty = line(profile, slot, "");
        let empty = empty
            .windows(4)
            .position(|w| w == b"main")
            .map(|pos| {
                let mut bytes = empty;
                bytes.drain(pos..pos + 4);
                bytes
            })
            .unwrap();
        let parsed = header(one(profile, &empty));
        assert_eq!(parsed.thread.unwrap().length().get(), 0);
        assert_eq!(parsed.message.header_content_range.length().get(), 0);
    }
    let bytes = b"2026-09-03T10:15:20.123Z ERROR [] 1 --- [] [] a                                        : ";
    let parsed = header(one(JavaLogProfile::SpringBootModern, bytes));
    assert_eq!(parsed.context.unwrap().length().get(), 0);
    assert_eq!(parsed.application.unwrap().length().get(), 0);
}

#[test]
fn chunk_sizes_do_not_change_metadata_or_terminator_semantics() {
    for profile in PROFILES {
        let mut bytes = b"prefix\n".to_vec();
        bytes.extend(line(profile, "ERROR", "first - still message"));
        bytes.extend_from_slice(b"\r\n\n");
        let mut invalid = line(profile, "ABCDE", "");
        invalid[5..7].copy_from_slice(b"99");
        bytes.extend(invalid);
        bytes.push(b'\n');
        bytes.extend(line(profile, "DEBUG", "last"));
        let fixture = Fixture::bytes(&bytes);
        let snapshot = fixture.snapshot();
        let expected = scan(Arc::clone(&snapshot), profile, 4096);
        assert_eq!(expected[0], HeaderClassification::NonHeader);
        assert_eq!(expected[2], HeaderClassification::NonHeader);
        assert!(matches!(
            expected[3],
            HeaderClassification::MalformedHeader(_)
        ));
        let first = header(expected[1]);
        assert_eq!(first.header_line.line_number().get(), 1);
        assert_eq!(first.timestamp.source.offset().get(), 7);
        assert_eq!(
            first.message.evidence_byte_range.end().get(),
            first.message.header_content_range.end().get() + 2
        );
        assert_eq!(
            source(&bytes, first.message.header_content_range),
            b"first - still message"
        );
        for size in 1..=128 {
            assert_eq!(
                scan(Arc::clone(&snapshot), profile, size),
                expected,
                "{profile:?} chunk={size}"
            );
        }
    }
    let fixture = Fixture::bytes(b"");
    assert!(scan(fixture.snapshot(), PROFILES[0], 1).is_empty());
}

#[test]
fn huge_fields_are_streamed_from_a_bounded_fixture_generator() {
    const REPEATS: u64 = 512;
    const BLOCK: &[u8; 4096] = &[b'x'; 4096];
    for profile in PROFILES {
        let spring = matches!(
            profile,
            JavaLogProfile::SpringBootModern | JavaLogProfile::SpringBootClassic
        );
        let fixture = Fixture::streamed(|file| {
            write!(file, "{} ", timestamp(profile)).unwrap();
            if spring {
                file.write_all(b"ERROR ").unwrap();
            }
            if profile == JavaLogProfile::SpringBootModern {
                file.write_all(b"[").unwrap();
                for _ in 0..REPEATS {
                    file.write_all(BLOCK).unwrap();
                }
                file.write_all(b"] ").unwrap();
            }
            if spring {
                file.write_all(b"123 --- ").unwrap();
            }
            if profile == JavaLogProfile::SpringBootModern {
                file.write_all(b"[").unwrap();
                for _ in 0..REPEATS {
                    file.write_all(BLOCK).unwrap();
                }
                file.write_all(b"] ").unwrap();
            }
            file.write_all(b"[").unwrap();
            for _ in 0..REPEATS {
                file.write_all(BLOCK).unwrap();
            }
            file.write_all(b"] ").unwrap();
            if spring {
                file.write_all(b"logger                                   : ")
                    .unwrap();
            } else {
                file.write_all(b"ERROR ").unwrap();
                for _ in 0..REPEATS {
                    file.write_all(BLOCK).unwrap();
                }
                file.write_all(b" - ").unwrap();
            }
            for _ in 0..REPEATS {
                file.write_all(BLOCK).unwrap();
            }
            file.write_all(b"\r\n").unwrap();
        });
        let snapshot = fixture.snapshot();
        let expected = scan(Arc::clone(&snapshot), profile, 4096);
        let parsed = header(expected[0]);
        assert_eq!(
            parsed.thread.unwrap().length().get(),
            REPEATS * BLOCK.len() as u64
        );
        assert_eq!(
            parsed.message.header_content_range.length().get(),
            REPEATS * BLOCK.len() as u64
        );
        if profile == JavaLogProfile::SpringBootModern {
            assert_eq!(
                parsed.context.unwrap().length().get(),
                REPEATS * BLOCK.len() as u64
            );
            assert_eq!(
                parsed.application.unwrap().length().get(),
                REPEATS * BLOCK.len() as u64
            );
        } else if !spring {
            assert_eq!(
                parsed.logger.unwrap().length().get(),
                REPEATS * BLOCK.len() as u64
            );
        }
        assert_eq!(scan(Arc::clone(&snapshot), profile, 257), expected);
        // Classifier and public metadata are Copy/inline; neither owns text.
        assert!(std::mem::size_of::<JavaHeaderClassifier>() < 2048);
        assert!(std::mem::size_of::<JavaLogEvent>() < 2048);
        assert!(!std::mem::needs_drop::<JavaHeaderClassifier>());
        assert!(!std::mem::needs_drop::<JavaLogEvent>());
    }
}

#[test]
fn timestamps_preserve_local_components_precision_and_explicit_offsets() {
    let profile = JavaLogProfile::SpringBootModern;
    for (text, epoch, offset, nanos) in [
        ("1970-01-01T00:00:00.000Z", 0, 0, 0),
        ("1970-01-01T08:00:00.123+08:00", 0, 28_800, 123_000_000),
        ("1969-12-31T16:00:00.000-08:00", 0, -28_800, 0),
        ("1969-12-31T23:59:59.999Z", -1, 0, 999_000_000),
        ("2000-03-01T00:00:00.000Z", 951_868_800, 0, 0),
        ("0000-01-01T00:00:00.000Z", -62_167_219_200, 0, 0),
        ("9999-12-31T23:59:59.999Z", 253_402_300_799, 0, 999_000_000),
    ] {
        let mut bytes = line(profile, "ERROR", "");
        bytes.splice(..timestamp(profile).len(), text.bytes());
        let parsed = header(one(profile, &bytes));
        let value = parsed.timestamp.parsed.unwrap();
        assert_eq!(source(&bytes, parsed.timestamp.source), text.as_bytes());
        assert_eq!(value.fractional_precision(), 3);
        assert_eq!(value.fractional_value() * 1_000_000, nanos);
        assert_eq!(
            value.timezone(),
            TimestampTimezone::ExplicitOffset { seconds: offset }
        );
        assert_eq!(
            value.absolute_instant(),
            Some(AbsoluteInstant {
                unix_seconds: epoch,
                nanosecond: nanos
            })
        );
    }
    for profile in PROFILES.into_iter().skip(1) {
        let value = header(one(profile, &line(profile, "DEBUG", "")))
            .timestamp
            .parsed
            .unwrap();
        assert_eq!(
            value.local(),
            LocalDateTimeParts {
                year: 2026,
                month: 9,
                day: 3,
                hour: 10,
                minute: 15,
                second: 20
            }
        );
        assert_eq!(value.timezone(), TimestampTimezone::UnspecifiedTimezone);
        assert_eq!(value.absolute_instant(), None);
    }
}

#[test]
fn bad_calendar_digits_and_offset_values_are_independent_field_errors() {
    for profile in PROFILES {
        for (start, replacement) in [
            (0, b"abcd".as_slice()),
            (0, b"1900"),
            (5, b"00"),
            (5, b"13"),
            (8, b"00"),
            (8, b"32"),
            (11, b"24"),
            (14, b"60"),
            (17, b"60"),
            (20, b"xyz"),
        ] {
            let mut bytes = line(profile, "DEBUG", "");
            // 1900-02-29 is the non-leap century case.
            if start == 0 && replacement == b"1900" {
                bytes[5..10].copy_from_slice(b"02-29");
            }
            bytes[start..start + replacement.len()].copy_from_slice(replacement);
            let parsed = malformed(one(profile, &bytes));
            assert_eq!(parsed.field_errors, HeaderFieldErrors::TIMESTAMP);
            assert_eq!(parsed.level.parsed, Some(LogLevel::Debug));
            assert_eq!(parsed.timestamp.parsed, None);
        }
        let mut bytes = line(profile, "DEBUG", "");
        bytes[..10].copy_from_slice(b"2000-02-29");
        assert!(header(one(profile, &bytes)).timestamp.parsed.is_some());
    }
    for offset in ["+24:00", "+00:60", "-99:99", "+ab:cd"] {
        let mut bytes = line(PROFILES[0], "DEBUG", "");
        bytes[23..29].copy_from_slice(offset.as_bytes());
        assert_eq!(
            malformed(one(PROFILES[0], &bytes)).field_errors,
            HeaderFieldErrors::TIMESTAMP
        );
    }
    for offset in ["+23:59", "-23:59", "-00:00"] {
        let mut bytes = line(PROFILES[0], "DEBUG", "");
        bytes[23..29].copy_from_slice(offset.as_bytes());
        assert!(header(one(PROFILES[0], &bytes)).timestamp.parsed.is_some());
    }
}

#[test]
fn timestamp_layout_and_precision_are_frozen_per_profile() {
    for profile in PROFILES {
        for text in [
            "10:15:20.123",
            "2026-09-03T10:15:20.12Z",
            "2026-09-03T10:15:20.1234Z",
            "2026-09-03 10:15:20.12",
            "2026-09-03 10:15:20.1234",
        ] {
            let mut bytes = line(profile, "ERROR", "");
            bytes.splice(..timestamp(profile).len(), text.bytes());
            assert_eq!(
                one(profile, &bytes),
                HeaderClassification::NonHeader,
                "{profile:?} {text}"
            );
        }
        let wrong = match profile {
            JavaLogProfile::SpringBootModern => "2026-09-03 10:15:20.123+08:00",
            JavaLogProfile::LogbackDateThreadLevelLogger => "2026-09-03 10:15:20.123",
            _ => "2026-09-03 10:15:20,123",
        };
        let mut bytes = line(profile, "ERROR", "");
        bytes.splice(..timestamp(profile).len(), wrong.bytes());
        assert_eq!(one(profile, &bytes), HeaderClassification::NonHeader);
    }
}

#[test]
fn descriptors_must_match_complete_content_and_generation() {
    let fixture = Fixture::bytes(&line(PROFILES[1], "ERROR", ""));
    let snapshot = fixture.snapshot();
    let mut cursor = PhysicalLineCursor::new(
        Arc::clone(&snapshot),
        ScanOptions::new(ByteLength::new(8)).unwrap(),
    )
    .unwrap();
    let mut classifier = JavaHeaderClassifier::new(PROFILES[1], snapshot.generation());
    let mut skipped = false;
    let descriptor = cursor
        .visit_next_line(|chunk| {
            if !skipped {
                skipped = true;
                return Ok(());
            }
            classifier.push(chunk)
        })
        .unwrap()
        .unwrap();
    assert_eq!(
        classifier.finish(descriptor),
        Err(HeaderError::DescriptorMismatch)
    );
    assert_eq!(
        JavaHeaderClassifier::new(PROFILES[1], snapshot.generation()).finish(descriptor),
        Err(HeaderError::DescriptorMismatch)
    );
    let other = fixture.snapshot();
    assert_eq!(
        JavaHeaderClassifier::new(PROFILES[1], other.generation()).finish(descriptor),
        Err(HeaderError::GenerationMismatch)
    );
}

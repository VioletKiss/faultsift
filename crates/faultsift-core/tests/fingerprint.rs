mod support;
use faultsift_core::patterns::*;
use faultsift_file_access::{ByteLength, ByteRange, FileSnapshot};
use faultsift_java_parser::{ExceptionStatus, JavaLogEvent, JavaLogParser, JavaLogProfile};
use faultsift_line_access::{PhysicalLineCursor, ScanOptions};
use std::{cell::Cell, io::Write, sync::Arc};
use support::Fixture;

fn events(s: &Arc<FileSnapshot>, chunk: usize) -> Vec<JavaLogEvent> {
    let cursor = PhysicalLineCursor::new(
        s.clone(),
        ScanOptions::new(ByteLength::new(chunk as u64)).unwrap(),
    )
    .unwrap();
    let mut parser = JavaLogParser::new(JavaLogProfile::LogbackDateThreadLevelLogger, cursor);
    let mut events = Vec::new();
    while let Some(e) = parser.next_event().unwrap() {
        events.push(e);
    }
    events
}
fn fixture(rows: &[(&str, &[u8])]) -> Fixture {
    Fixture::write(|w| {
        for (logger, msg) in rows {
            write!(w, "2026-09-03 10:15:20,123 [main] ERROR {logger} - ").unwrap();
            w.write_all(msg).unwrap();
            w.write_all(b"\n").unwrap();
        }
    })
}

#[test]
fn golden_digest_and_exact_comparison_across_parser_and_source_splits() {
    let f = fixture(&[
        ("L", b"orderId=17 failed"),
        ("L", b"orderId=0009 failed"),
        ("M", b"orderId=17 failed"),
        ("L", b"orderId=<Order> failed"),
        ("L", b"orderId=\0\x01\x01 failed"),
    ]);
    let snap = f.snapshot();
    for parse_chunk in [1, 7, 512] {
        let e = events(&snap, parse_chunk);
        assert_eq!(e.len(), 5);
        let keys = e.iter().map(PatternKey::from_event).collect::<Vec<_>>();
        for chunk in [1, 2, 7, 64, 4096] {
            let mut rep = PatternSource::new(&snap, 5.try_into().unwrap(), &|| false).unwrap();
            let mut src = PatternSource::new(&snap, chunk.try_into().unwrap(), &|| false).unwrap();
            let d = fingerprint(keys[0], &mut src).unwrap();
            let hex = d.iter().map(|b| format!("{b:02x}")).collect::<String>();
            assert_eq!(
                hex,
                "8128fabb19c59c605e07e71a54c4dcaa52b586b3093bdf8c018cae4e19c6d856"
            );
            for (i, &k) in keys.iter().enumerate() {
                assert_eq!(same_pattern(keys[0], k, &mut src, &mut rep).unwrap(), i < 2);
                assert_eq!(d == fingerprint(k, &mut src).unwrap(), i < 2);
            }
        }
    }
}
#[test]
fn evidence_class_and_presence_boundaries() {
    let f = fixture(&[
        ("L", b"failed\nPrimary\n\tat one\nCaused by: Deep"),
        (
            "L",
            b"failed\nPrimary: detail\n\tat two\nCaused by: Deep: details",
        ),
        ("L", b"failed\nPrimary\nCaused by: Other"),
        (
            "L",
            b"failed\nPrimary\nCaused by: Deep\nCaused by: Bad class",
        ),
        (
            "L",
            b"failed\nPrimary\nCaused by: Other\nCaused by: Bad class",
        ),
        (
            "L",
            b"failed\nSecond\nCaused by: Deep\nCaused by: Bad class",
        ),
    ]);
    let snap = f.snapshot();
    let e = events(&snap, 3);
    assert_eq!(e.len(), 6);
    assert_eq!(e[0].exception.status, ExceptionStatus::Recognized);
    assert_eq!(e[3].exception.status, ExceptionStatus::Partial);
    for event in &e {
        let summary = event.exception;
        assert_eq!(
            PatternKey::from_event(event).exception_fields(),
            (
                summary.status,
                summary.primary_class,
                summary.deepest_primary_cause_class
            )
        );
    }
    let mut src = PatternSource::new(&snap, 3.try_into().unwrap(), &|| false).unwrap();
    let mut rep = PatternSource::new(&snap, 5.try_into().unwrap(), &|| false).unwrap();
    let mut eq = |a: &JavaLogEvent, b: &JavaLogEvent, src: &mut PatternSource<'_>| {
        same_pattern(
            PatternKey::from_event(a),
            PatternKey::from_event(b),
            src,
            &mut rep,
        )
        .unwrap()
    };
    assert!(eq(&e[0], &e[1], &mut src));
    for (a, b) in [(0, 2), (0, 3), (3, 4), (3, 5)] {
        assert!(!eq(&e[a], &e[b], &mut src));
    }
    let mut absent = e[0];
    absent.exception.deepest_primary_cause_class = None;
    let mut empty = absent;
    empty.exception.deepest_primary_cause_class =
        Some(ByteRange::new(e[0].physical_range.offset(), ByteLength::new(0)).unwrap());
    assert!(!eq(&absent, &empty, &mut src));
}
#[test]
fn failures_during_replay_never_complete_a_key() {
    let f = fixture(&[("L", b"failed"), ("M", &[b'Z'; 16384])]);
    let mut writer = std::fs::OpenOptions::new().append(true).open(&f.0).unwrap();
    let snap = f.snapshot();
    let e = events(&snap, 512);
    let a = PatternKey::from_event(&e[0]);
    let b = PatternKey::from_event(&e[1]);
    let other_fixture = Fixture::bytes(b"independent generation");
    let other = other_fixture.snapshot();
    let mut src = PatternSource::new(&other, 1.try_into().unwrap(), &|| false).unwrap();
    let mut rep = PatternSource::new(&snap, 31.try_into().unwrap(), &|| false).unwrap();
    assert!(matches!(
        same_pattern(a, b, &mut src, &mut rep),
        Err(PatternError::WrongGeneration)
    ));
    let calls = Cell::new(0);
    let cancel = || {
        calls.set(calls.get() + 1);
        calls.get() > 180
    };
    let mut src = PatternSource::new(&snap, 32.try_into().unwrap(), &cancel).unwrap();
    let mut rep = PatternSource::new(&snap, 31.try_into().unwrap(), &cancel).unwrap();
    assert!(matches!(
        same_pattern(a, b, &mut src, &mut rep),
        Err(PatternError::Cancelled)
    ));
    calls.set(0);
    assert!(matches!(
        fingerprint(b, &mut src),
        Err(PatternError::Cancelled)
    ));
    writer.write_all(b"!").unwrap();
    snap.validate().unwrap();
    let mut src = PatternSource::new(&snap, 3.try_into().unwrap(), &|| false).unwrap();
    assert!(matches!(
        fingerprint(a, &mut src),
        Err(PatternError::Source(_))
    ));
    assert!(matches!(
        same_pattern(a, b, &mut src, &mut rep),
        Err(PatternError::Source(_))
    ));
}

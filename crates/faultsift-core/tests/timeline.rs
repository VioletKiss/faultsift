mod support;
use faultsift_core::{
    patterns::{AggregateOptions, PatternBudget, PatternError},
    timeline::*,
};
use faultsift_file_access::{ByteLength, FileAccessError};
use faultsift_java_parser::JavaLogProfile;
use faultsift_line_access::ScanOptions;
use std::{
    cell::{Cell, RefCell},
    io::Write,
};
use support::Fixture;

const CLASSIC: JavaLogProfile = JavaLogProfile::SpringBootClassic;
const MODERN: JavaLogProfile = JavaLogProfile::SpringBootModern;
fn options(chunk: usize, buckets: usize, pairs: usize) -> TimelineOptions {
    TimelineOptions {
        patterns: AggregateOptions {
            budget: PatternBudget {
                max_patterns: 8,
                max_table_bytes: PatternBudget::bytes_for_patterns(8).unwrap(),
            },
            read_window: chunk.try_into().unwrap(),
            scan: ScanOptions::new(ByteLength::new(chunk as u64)).unwrap(),
        },
        width_seconds: 60.try_into().unwrap(),
        max_buckets: buckets,
        max_pattern_buckets: pairs,
    }
}
fn classic(t: &str, level: &str, logger: &str, msg: &str) -> String {
    format!("{t} {level:>5} 1 --- [worker] {logger:40} : {msg}\n")
}
fn modern(t: &str) -> String {
    format!(
        "{t} ERROR [ctx] 1 --- [app] [worker] {:40} : message\n",
        "L"
    )
}
fn series(warn: u64, error: u64, pattern_events: u64) -> SeriesCounts {
    SeriesCounts {
        warn,
        error,
        pattern_events,
    }
}

#[test]
fn progress_counts_each_consumed_scan_buffer_once_even_with_replay() {
    let row = classic("1970-01-01 00:00:00.000", "ERROR", "A", "orderId=17");
    let mut raw = b"\xff\r\n\n".to_vec();
    raw.extend_from_slice(row.repeat(3).as_bytes());
    raw.extend_from_slice(&[b'x'; 8193]);
    for chunk in [1, 2, 7, 1024, 16384] {
        let file = Fixture::bytes(&raw);
        let mut offsets = Vec::new();
        let timeline = build_timeline_with_progress(
            file.snapshot(),
            CLASSIC,
            options(chunk, 1, 2),
            &|| false,
            |offset| offsets.push(offset),
        )
        .unwrap();
        assert_eq!(timeline.patterns().counts().eligible, 3);
        assert_eq!(timeline.patterns().len(), 2);
        let expected: Vec<_> = (0..raw.len() as u64)
            .step_by(chunk)
            .chain([raw.len() as u64])
            .collect();
        assert_eq!(offsets, expected);
    }
    let empty = Fixture::bytes(b"");
    let mut offsets = Vec::new();
    build_timeline_with_progress(
        empty.snapshot(),
        CLASSIC,
        options(8, 1, 1),
        &|| false,
        |offset| offsets.push(offset),
    )
    .unwrap();
    assert_eq!(offsets, [0]);
}

#[test]
fn cancellation_during_one_long_line_does_not_report_eof() {
    let file = Fixture::bytes(&[b'x'; 8193]);
    let latest = Cell::new(0);
    let result = build_timeline_with_progress(
        file.snapshot(),
        CLASSIC,
        options(64, 1, 1),
        &|| latest.get() >= 128,
        |offset| latest.set(offset),
    );
    assert!(matches!(
        result,
        Err(TimelineError::Patterns(PatternError::Cancelled))
    ));
    assert_eq!(latest.get(), 128);
}

#[test]
fn overlap_and_exact_group_activity_follow_each_logical_event() {
    let a = "1970-01-01 00:00:00.000";
    let b = "1970-01-01 00:01:00.000";
    let c = "1970-01-01 00:02:00.000";
    let bad = "1970-02-30 00:00:20.000";
    // First and last occurrences of group 0 are outside its middle bucket.
    let rows = [
        "prefix\n\tat isolated".to_owned() + "\n",
        classic(c, "ERROR", "A", "orderId=1"),
        classic(a, "WARN", "A", "orderId=2"),
        classic(b, "ERROR", "A", "orderId=3"),
        classic(c, "WARN", "A", "orderId=4"),
        classic(b, "WARN", "B", "orderId=3"),
        classic(a, "ERROR", "", "no logger"),
        classic(
            a,
            "INFO",
            "A",
            "stack\nPrimary\n\tat frame\nCaused by: Root",
        ),
        classic(a, "BOGUS", "A", "failed\nPrimary\nCaused by: Bad class"),
        classic(b, "INFO", "A", "isolated\n\tat line"),
        classic(bad, "WARN", "A", "orderId=9"),
        classic(bad, "ERROR", "", "no logger"),
        classic(bad, "INFO", "A", "ordinary"),
    ];
    let raw = rows.concat().replace('\n', "\r\n");
    let f = Fixture::bytes(raw.trim_end().as_bytes());
    let snap = f.snapshot();
    for chunk in [1, 7, 2048] {
        let t = build_timeline(snap.clone(), CLASSIC, options(chunk, 3, 6), &|| false).unwrap();
        assert_eq!(t.axis(), TimeAxis::LocalCivil);
        assert_eq!(t.patterns().generation(), snap.generation());
        assert_eq!(t.patterns().counts().events, 13);
        assert_eq!(
            t.missing_time(),
            UntimedCounts {
                events: 1,
                series: series(0, 0, 0)
            }
        );
        assert_eq!(
            t.invalid_time(),
            UntimedCounts {
                events: 3,
                series: series(1, 1, 1)
            }
        );
        assert_eq!(
            t.buckets(-100..300),
            [
                TimeBucket {
                    start_second: 0,
                    counts: series(1, 1, 3)
                },
                TimeBucket {
                    start_second: 60,
                    counts: series(1, 1, 2)
                },
                TimeBucket {
                    start_second: 120,
                    counts: series(1, 1, 2)
                },
            ]
        );
        let active = t.pattern_buckets(1..179);
        assert_eq!(
            active
                .iter()
                .map(|r| (r.start_second, r.group_index, r.occurrences))
                .collect::<Vec<_>>(),
            [
                (0, 0, 1),
                (0, 2, 1),
                (0, 3, 1),
                (60, 0, 1),
                (60, 1, 1),
                (120, 0, 2)
            ]
        );
        let g = t.patterns().groups(0..1).unwrap().next().unwrap();
        assert_eq!(g.count, 5);
        assert_eq!(
            t.patterns().counts().eligible,
            active.iter().map(|r| r.occurrences).sum::<u64>()
                + t.invalid_time().series.pattern_events
        );
        assert_eq!(t.pattern_buckets(60..61).len(), 2);
        assert_eq!(t.buckets(59..60).len(), 1);
        assert_eq!(t.buckets(59..61).len(), 2);
        assert!(t.buckets(60..60).is_empty());
        assert!(t.pattern_buckets(180..999).is_empty());
    }
}

#[test]
fn pattern_activity_counts_sparse_minutes_in_time_order_and_keeps_the_first_peak() {
    let early = "1969-12-31 23:59:59.000";
    let middle = "1970-01-01 00:00:00.000";
    let late = "1970-01-02 00:00:00.000";
    let invalid = "1970-02-30 00:00:00.000";
    let raw = [
        classic(late, "ERROR", "A", "failed").repeat(2),
        classic(late, "ERROR", "B", "failed").repeat(3),
        classic(invalid, "WARN", "A", "failed"),
        classic(middle, "ERROR", "A", "failed").repeat(2),
        classic(invalid, "ERROR", "C", "failed").repeat(2),
        classic(early, "WARN", "A", "failed"),
    ]
    .concat();
    let f = Fixture::bytes(raw.as_bytes());
    let t = build_timeline(f.snapshot(), CLASSIC, options(4, 3, 4), &|| false).unwrap();
    assert_eq!(
        t.pattern_activity(0),
        Some(PatternActivity {
            active_buckets: 3,
            untimed: 1,
            range: Some(ActivityRange {
                first_second: -60,
                last_second: 86_400,
                peak_second: 0,
                peak_count: 2,
            }),
        }),
    );
    assert_eq!(
        t.pattern_activity(1),
        Some(PatternActivity {
            active_buckets: 1,
            untimed: 0,
            range: Some(ActivityRange {
                first_second: 86_400,
                last_second: 86_400,
                peak_second: 86_400,
                peak_count: 3,
            }),
        }),
    );
    assert_eq!(
        t.pattern_activity(2),
        Some(PatternActivity {
            active_buckets: 0,
            untimed: 2,
            range: None
        })
    );
    assert_eq!(t.pattern_activity(3), None);
    assert_eq!(t.pattern_activity(usize::MAX), None);
}

#[test]
fn frequent_pattern_keeps_the_first_exact_maximum_and_resets_an_earlier_tie() {
    let row = |group_index, occurrences| PatternBucket {
        start_second: -60,
        group_index,
        occurrences,
    };
    let large = 1_u64 << 53;
    let rows = [
        row(1, large),
        row(4, large),
        row(7, large + 1),
        row(9, large + 1),
        row(10, 1),
    ];
    assert_eq!(FrequentPattern::in_bucket(&[]), None);
    assert_eq!(
        FrequentPattern::in_bucket(&[
            row(1, 1),
            PatternBucket {
                start_second: 0,
                ..row(2, 2)
            }
        ]),
        None
    );
    let best = FrequentPattern {
        group_index: 7,
        position: 2,
        occurrences: large + 1,
        tied: false,
    };
    assert_eq!(FrequentPattern::in_bucket(&rows[..3]), Some(best));
    assert_eq!(
        FrequentPattern::in_bucket(&rows),
        Some(FrequentPattern { tied: true, ..best })
    );
}

#[test]
fn whole_file_maximum_includes_untimed_groups_and_keeps_file_order() {
    let winner = |raw: &str| {
        let file = Fixture::bytes(raw.as_bytes());
        let t = build_timeline(file.snapshot(), CLASSIC, options(64, 1, 2), &|| false).unwrap();
        FrequentPattern::in_file(t.patterns())
    };
    let expected = |group_index, occurrences, tied| {
        Some(FrequentPattern {
            group_index,
            position: group_index,
            occurrences,
            tied,
        })
    };
    let a = classic("1970-01-01 00:00:00.000", "WARN", "A", "failed");
    let b = classic("1970-02-30 00:00:00.000", "ERROR", "B", "failed");
    let c = classic("1970-01-01 00:00:00.000", "ERROR", "C", "failed");
    assert_eq!(winner(""), None);
    assert_eq!(winner(&a.repeat(2)), expected(0, 2, false));
    assert_eq!(winner(&format!("{a}{c}")), expected(0, 1, true));
    assert_eq!(winner(&format!("{a}{c}{b}{b}")), expected(2, 2, false));
    assert_eq!(winner(&format!("{a}{b}{c}{c}{b}")), expected(1, 2, true));
}

#[test]
fn pattern_neighbors_require_an_exact_pair_and_skip_other_groups_and_gaps() {
    let raw = [
        classic("1970-01-01 00:01:00.000", "WARN", "other", "x"),
        classic("1970-01-02 00:00:00.000", "WARN", "target", "x"),
        classic("1970-02-30 00:00:00.000", "ERROR", "target", "x"),
        classic("1970-01-01 00:02:00.000", "ERROR", "target", "x"),
        classic("1969-12-31 23:59:59.000", "ERROR", "target", "x"),
        classic("1970-01-01 00:00:00.000", "WARN", "other", "x"),
        classic("1970-01-01 00:00:00.000", "WARN", "target", "x").repeat(2),
        classic("1970-01-01 00:00:00.000", "WARN", "single", "x"),
    ]
    .concat();
    let file = Fixture::bytes(raw.as_bytes());
    let t = build_timeline(file.snapshot(), CLASSIC, options(8, 5, 7), &|| false).unwrap();
    for (index, start, previous_second, next_second, occurrences) in [
        (1, -60, None, Some(0), 1),
        (1, 0, Some(-60), Some(120), 2),
        (1, 120, Some(0), Some(86_400), 1),
        (1, 86_400, Some(120), None, 1),
        (2, 0, None, None, 1),
    ] {
        assert_eq!(
            t.pattern_neighbors(index, start),
            Some(PatternNeighbors {
                previous_second,
                next_second,
                occurrences,
            })
        );
    }
    for (index, start) in [
        (1, 60),
        (1, 1),
        (1, i64::MIN),
        (1, i64::MAX),
        (usize::MAX, 0),
    ] {
        assert_eq!(t.pattern_neighbors(index, start), None);
    }
}

#[test]
fn pattern_peak_counts_occurrences_independently_and_keeps_the_earliest_tie() {
    let repeated = |time| classic(time, "INFO", "L", "failure\njava.lang.Exception");
    let start = "1970-01-01 00:00:00.000";
    let raw = [
        repeated("1970-01-02 00:00:00.000").repeat(3),
        classic(start, "WARN", "L", "warning"),
        classic(start, "ERROR", "L", "error"),
        classic(start, "ERROR", "", "empty logger").repeat(4),
        repeated("1970-02-30 00:00:00.000").repeat(5),
        repeated("1970-01-01 00:02:00.000").repeat(3),
    ]
    .concat();
    let f = Fixture::bytes(raw.as_bytes());
    let t = build_timeline(f.snapshot(), CLASSIC, options(16, 3, 4), &|| false).unwrap();
    assert_eq!(t.invalid_time().series.pattern_events, 5);
    assert_eq!(t.pattern_buckets(0..60).len(), 2);
    assert_eq!(t.pattern_buckets(120..180).len(), 1);
    let peaks = t.peaks();
    assert_eq!(peaks.severity, t.severity_peaks());
    assert_eq!(peaks.severity.error.unwrap().count, 5);
    assert_eq!(peaks.severity.warn.unwrap().count, 1);
    assert_eq!(
        peaks.pattern_events,
        Some(SeriesPeak {
            bucket_index: 1,
            start_second: 120,
            count: 3,
        })
    );
}

#[test]
fn pattern_peak_is_absent_when_only_severity_has_a_timed_count() {
    let raw = [
        classic("1970-01-01 00:00:00.000", "WARN", "", "empty logger"),
        classic("1970-02-30 00:00:00.000", "ERROR", "L", "untimed"),
    ]
    .concat();
    let f = Fixture::bytes(raw.as_bytes());
    let t = build_timeline(f.snapshot(), CLASSIC, options(16, 1, 0), &|| false).unwrap();
    assert_eq!(t.invalid_time().series.pattern_events, 1);
    let peaks = t.peaks();
    assert_eq!(peaks.severity.warn.unwrap().count, 1);
    assert_eq!(peaks.pattern_events, None);
}

#[test]
fn severity_peaks_use_earliest_tied_bucket_and_ignore_untimed_counts() {
    let early = "1969-12-31 23:59:59.000";
    let late = "1970-01-01 08:00:00.000";
    let raw = [
        classic(late, "ERROR", "L", "failed").repeat(2),
        classic(early, "WARN", "L", "warning"),
        classic("1970-02-30 00:00:00.000", "ERROR", "L", "failed").repeat(4),
        classic(early, "ERROR", "L", "failed").repeat(2),
        classic(late, "WARN", "L", "warning").repeat(3),
    ]
    .concat();
    let f = Fixture::bytes(raw.as_bytes());
    let t = build_timeline(f.snapshot(), CLASSIC, options(16, 2, 4), &|| false).unwrap();
    assert_eq!(t.invalid_time().series.error, 4);
    assert_eq!(
        t.severity_peaks(),
        SeverityPeaks {
            error: Some(SeverityPeak {
                bucket_index: 0,
                start_second: -60,
                count: 2,
            }),
            warn: Some(SeverityPeak {
                bucket_index: 1,
                start_second: 8 * 3600,
                count: 3,
            }),
        }
    );
}

#[test]
fn explicit_offsets_align_to_utc_with_floor_on_both_sides_of_epoch() {
    let f = Fixture::bytes(
        [
            modern("1970-01-01T01:00:00.000+01:00"),
            modern("1969-12-31T19:00:00.999-05:00"),
            modern("1969-12-31T23:59:59.999Z"),
            modern("1970-01-01T00:00:59.999Z"),
            modern("1970-01-01T00:01:00.000Z"),
            modern("1970-02-30T00:00:00.000Z"),
        ]
        .concat()
        .as_bytes(),
    );
    let t = build_timeline(f.snapshot(), MODERN, options(3, 3, 3), &|| false).unwrap();
    assert_eq!(t.axis(), TimeAxis::Utc);
    assert_eq!(t.width_seconds().get(), 60);
    assert_eq!(
        t.buckets(-1000..1000)
            .iter()
            .map(|r| (r.start_second, r.counts.error))
            .collect::<Vec<_>>(),
        [(-60, 1), (0, 3), (60, 1)]
    );
    assert_eq!(t.invalid_time().series, series(0, 1, 1));
    assert_eq!(t.severity_peaks().error.unwrap().start_second, 0);
    assert_eq!(t.severity_peaks().warn, None);
}

#[test]
fn non_minute_width_aligns_to_origin_across_midnight() {
    let f = Fixture::bytes(
        [
            modern("1969-12-31T23:59:59.999Z"),
            modern("1970-01-01T00:00:06.999Z"),
            modern("1970-01-01T00:00:07.000Z"),
            modern("1970-01-02T00:00:00.000Z"),
        ]
        .concat()
        .as_bytes(),
    );
    let mut opts = options(2, 4, 4);
    opts.width_seconds = 7.try_into().unwrap();
    let timeline = build_timeline(f.snapshot(), MODERN, opts, &|| false).unwrap();
    let group = timeline.patterns().groups(0..1).unwrap().next().unwrap();
    for (sample, expected) in [(&group.first, -7), (group.last(), 86394)] {
        assert_eq!(
            timeline
                .bucket_start(sample.timestamp.parsed.unwrap())
                .unwrap(),
            expected
        );
    }
    assert_eq!(
        timeline
            .buckets(i64::MIN..i64::MAX)
            .iter()
            .map(|b| b.start_second)
            .collect::<Vec<_>>(),
        [-7, 0, 7, 86394]
    );
    assert_eq!(timeline.pattern_buckets(86400..86401)[0].occurrences, 1);
    let activity = timeline.pattern_activity(0).unwrap();
    assert_eq!(activity.active_buckets, 4);
    assert_eq!(activity.range.unwrap().peak_second, -7);
}
#[test]
fn fatal_is_only_pattern_activity_and_civil_time_stays_local() {
    let f=Fixture::bytes(b"1969-12-31 23:59:59.999 [main] FATAL L - down\n1970-01-01 00:00:00.000 [main] ERROR L - down");
    let t = build_timeline(
        f.snapshot(),
        JavaLogProfile::Log4j2DateThreadLevelLogger,
        options(1, 2, 2),
        &|| false,
    )
    .unwrap();
    assert_eq!(t.axis(), TimeAxis::LocalCivil);
    let group = t.patterns().groups(0..1).unwrap().next().unwrap();
    assert_eq!(
        t.bucket_start(group.first.timestamp.parsed.unwrap())
            .unwrap(),
        -60
    );
    assert_eq!(
        t.bucket_start(group.last().timestamp.parsed.unwrap())
            .unwrap(),
        0
    );
    assert_eq!(t.buckets(-1..0)[0].counts, series(0, 0, 1));
    assert_eq!(t.buckets(0..1)[0].counts, series(0, 1, 1));
    assert_eq!(t.severity_peaks().error.unwrap().bucket_index, 1);
    assert_eq!(t.severity_peaks().warn, None);
    let f = Fixture::bytes(b"2000-02-29 00:00:00,000 [main] WARN  L - leap day");
    let t = build_timeline(
        f.snapshot(),
        JavaLogProfile::LogbackDateThreadLevelLogger,
        options(4, 1, 1),
        &|| false,
    )
    .unwrap();
    assert_eq!(t.axis(), TimeAxis::LocalCivil);
    assert_eq!(t.buckets(951782400..951782401)[0].counts, series(1, 0, 1));
}

#[test]
fn limits_charge_only_new_keys_and_do_not_publish_prefixes() {
    let t0 = "1970-01-01 00:00:00.000";
    let t1 = "1970-01-01 00:01:00.000";
    let a = classic(t0, "WARN", "A", "same");
    let b = classic(t0, "ERROR", "B", "same");
    let c = classic(t1, "WARN", "A", "same");
    let input = format!("{a}{a}{b}{c}");
    let f = Fixture::bytes(input.as_bytes());
    let snap = f.snapshot();
    for (opts, want, offset, line) in [
        (
            options(4, 1, 9),
            CapacityResource::Buckets,
            2 * a.len() + b.len(),
            3,
        ),
        (
            options(4, 2, 1),
            CapacityResource::PatternBuckets,
            2 * a.len(),
            2,
        ),
    ] {
        let Err(TimelineError::Capacity {
            resource,
            limit,
            generation,
            event_bytes,
            event_lines,
        }) = build_timeline(snap.clone(), CLASSIC, opts, &|| false)
        else {
            panic!("expected capacity error")
        };
        assert_eq!(limit, 1);
        assert_eq!(resource, want);
        assert_eq!(generation, snap.generation());
        assert_eq!(event_bytes.offset().get(), offset as u64);
        assert_eq!(event_lines.start().get(), line);
    }
    let mut narrow = options(4, 2, 3);
    narrow.patterns.budget.max_patterns = 1;
    assert!(matches!(
        build_timeline(snap.clone(), CLASSIC, narrow, &|| false),
        Err(TimelineError::Patterns(PatternError::BudgetExceeded(_)))
    ));
    let ready = build_timeline(snap, CLASSIC, options(4, 2, 3), &|| false).unwrap();
    assert_eq!(ready.buckets(0..1)[0].counts, series(2, 1, 3));
    for bytes in [
        b"".as_slice(),
        classic(t0, "INFO", "A", "neutral").as_bytes(),
        b"unheaded lines\n\xff\0",
    ] {
        let f = Fixture::bytes(bytes);
        let ready = build_timeline(f.snapshot(), CLASSIC, options(4, 0, 0), &|| false).unwrap();
        assert!(ready.buckets(i64::MIN..i64::MAX).is_empty());
        assert_eq!(ready.severity_peaks(), SeverityPeaks::default());
        assert_eq!(ready.peaks(), TimelinePeaks::default());
    }
}
#[test]
fn bounded_storage_for_repetition_and_large_time_gaps() {
    let file = Fixture::write(|w| {
        for day in ["9999-12-31", "0000-01-01"] {
            for minute in (0..60).rev() {
                for _ in 0..10 {
                    w.write_all(
                        classic(&format!("{day} 00:{minute:02}:00.000"), "WARN", "A", "same")
                            .as_bytes(),
                    )
                    .unwrap();
                }
            }
        }
    });
    let t = build_timeline(file.snapshot(), CLASSIC, options(4096, 120, 120), &|| false).unwrap();
    let buckets = t.buckets(i64::MIN..i64::MAX);
    assert_eq!(buckets.len(), 120);
    assert!(
        buckets
            .windows(2)
            .all(|r| r[0].start_second < r[1].start_second)
    );
    assert!(buckets.iter().all(|r| r.counts == series(10, 0, 10)));
    assert_eq!(t.patterns().counts().eligible, 1200);
    assert!(t.buckets(-50..50).is_empty());
}
#[test]
fn cancellation_and_mutation_in_the_final_callback_fail_atomically() {
    let file = Fixture::bytes(
        classic("2026-01-01 00:00:00.000", "ERROR", "L", "fail")
            .repeat(50)
            .as_bytes(),
    );
    let writer = RefCell::new(
        std::fs::OpenOptions::new()
            .append(true)
            .open(&file.0)
            .unwrap(),
    );
    let snap = file.snapshot();
    let count = Cell::new(0);
    let opts = options(5, 1, 1);
    let ready = build_timeline(snap.clone(), CLASSIC, opts, &|| {
        count.set(count.get() + 1);
        false
    })
    .unwrap();
    let final_call = count.replace(0);
    assert!(matches!(
        build_timeline(snap.clone(), CLASSIC, opts, &|| {
            count.set(count.get() + 1);
            count.get() == final_call / 2
        }),
        Err(TimelineError::Patterns(PatternError::Cancelled))
    ));
    count.set(0);
    let mutate = || {
        count.set(count.get() + 1);
        if count.get() == final_call {
            writer.borrow_mut().write_all(b"x").unwrap();
        }
        false
    };
    assert!(matches!(
        build_timeline(snap, CLASSIC, opts, &mutate),
        Err(TimelineError::Patterns(PatternError::Source(
            FileAccessError::StaleSnapshot { .. }
        )))
    ));
    assert_eq!(ready.patterns().counts().events, 50);
}

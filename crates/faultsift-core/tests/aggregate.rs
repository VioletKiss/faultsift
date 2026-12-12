mod support;
use faultsift_core::patterns::*;
use faultsift_file_access::{ByteLength, FileAccessError};
use faultsift_java_parser::JavaLogProfile;
use faultsift_line_access::ScanOptions;
use std::{cell::Cell, io::Write};
use support::Fixture;

const PROFILE: JavaLogProfile = JavaLogProfile::SpringBootClassic;
fn row(day: &str, level: &str, logger: &str, msg: &str) -> String {
    format!("2026-09-{day} 10:15:20.123 {level:>5} 1 --- [main] {logger:40} : {msg}\n")
}
fn options(n: usize, bytes: usize, chunk: usize) -> AggregateOptions {
    AggregateOptions {
        budget: PatternBudget {
            max_patterns: n,
            max_table_bytes: bytes,
        },
        scan: ScanOptions::new(ByteLength::new(chunk as u64)).unwrap(),
        read_window: chunk.try_into().unwrap(),
    }
}
#[test]
fn eligibility_counts_source_order_and_timestamp_evidence() {
    let rows = [
        "unheaded\nPrimary\n".to_owned(),
        row("04", "WARN", "L", "failed orderId=12"),
        row("04", "INFO", "L", "info only\n\tat isolated"),
        row("04", "ERROR", "", "empty"),
        row("04", "WARN", "A\tB", "bad logger\nPrimary"),
        row(
            "04",
            "INFO",
            "L",
            "exception\nPrimary\nCaused by: Root\nCaused by: Bad class",
        ),
        row("02", "ERROR", "L", "failed orderId=88"),
        row("32", "ERROR", "M", "failed orderId=1"),
        row("01", "BOGUS", "L", "invalid level, no class"),
    ];
    let file = Fixture::bytes(rows.concat().as_bytes());
    let snap = file.snapshot();
    for chunk in [1, 11, 4096] {
        let set = aggregate(
            snap.clone(),
            PROFILE,
            options(3, usize::MAX, chunk),
            &|| false,
        )
        .unwrap();
        assert_eq!(
            set.counts(),
            AggregateCounts {
                events: 9,
                eligible: 4,
                fallback: 1,
                empty_logger: 1,
                invalid_logger: 1,
                no_failure_evidence: 2,
                ..Default::default()
            }
        );
        assert_eq!(set.generation(), snap.generation());
        assert_eq!(set.profile(), PROFILE);
        assert_eq!(set.len(), 3);
        let groups = set.groups(0..3).unwrap().collect::<Vec<_>>();
        assert_eq!(
            groups.iter().map(|g| g.count).sum::<u64>(),
            set.counts().eligible
        );
        let g = groups[0];
        assert_eq!(g.count, 2);
        assert_eq!(g.first.lines.start().get(), 2);
        assert_eq!(g.first.bytes.offset().get(), rows[0].len() as u64);
        assert_eq!(g.first.timestamp.parsed.unwrap().local().day, 4);
        assert_eq!(g.last().timestamp.parsed.unwrap().local().day, 2);
        assert_eq!(
            g.last().bytes.offset().get(),
            rows[..6].iter().map(String::len).sum::<usize>() as u64
        );
        assert_eq!(
            groups[1].first.lines.end().get() - groups[1].first.lines.start().get(),
            4
        );
        assert!(groups[1].last_distinct.is_none());
        assert_eq!(groups[1].last(), &groups[1].first);
        assert!(groups[2].first.timestamp.parsed.is_none());
        assert_eq!(groups[2].first.timestamp.source.length().get(), 23);
        assert!(set.groups(0..4).is_none());
        assert_eq!(set.groups(2..3).unwrap().len(), 1);
    }
}
#[test]
fn capacity_hit_is_free_and_first_unaffordable_miss_is_terminal() {
    let a = row("04", "ERROR", "L", "orderId=12");
    let b = row("04", "WARN", "L", "orderId=8");
    let c = row("04", "WARN", "M", "orderId=12");
    let one = PatternBudget::bytes_for_patterns(1).unwrap();
    let file = Fixture::bytes(format!("{a}{b}").as_bytes());
    let repeat = aggregate(file.snapshot(), PROFILE, options(1, one, 3), &|| false).unwrap();
    assert_eq!(repeat.groups(0..1).unwrap().next().unwrap().count, 2);
    let full = Fixture::bytes(format!("{a}{b}{c}").as_bytes());
    let snap = full.snapshot();
    for (n, bytes, resource, used, need, at, line) in [
        (
            1,
            usize::MAX,
            BudgetResource::Patterns,
            1,
            2,
            a.len() + b.len(),
            2,
        ),
        (
            9,
            one + 1,
            BudgetResource::TableBytes,
            one,
            one * 2,
            a.len() + b.len(),
            2,
        ),
        (9, one - 1, BudgetResource::TableBytes, 0, one, 0, 0),
        (0, 0, BudgetResource::Patterns, 0, 1, 0, 0),
    ] {
        let Err(PatternError::BudgetExceeded(err)) =
            aggregate(snap.clone(), PROFILE, options(n, bytes, 8), &|| false)
        else {
            panic!("expected budget failure")
        };
        assert_eq!(err.resource, resource);
        assert_eq!(err.used, used);
        assert_eq!(err.required, need);
        assert_eq!(
            err.limit,
            if resource == BudgetResource::Patterns {
                n
            } else {
                bytes
            }
        );
        assert_eq!(err.event_bytes.offset().get(), at as u64);
        assert_eq!(err.generation, snap.generation());
        assert_eq!(err.event_lines.start().get(), line);
    }
    let retry = aggregate(snap.clone(), PROFILE, options(2, one * 2, 7), &|| false).unwrap();
    assert_eq!(retry.counts().eligible, 3);
    let empty = Fixture::bytes(b"");
    let ready = aggregate(empty.snapshot(), PROFILE, options(0, 0, 7), &|| false).unwrap();
    assert!(ready.is_empty());
    assert_eq!(ready.counts().events, 0);
}
#[test]
fn cancellation_and_eof_validation_discard_private_builds() {
    let f = Fixture::write(|w| {
        for i in 0..400 {
            w.write_all(row("04", "ERROR", "L", &format!("orderId={i}")).as_bytes())
                .unwrap();
        }
    });
    let mut writer = std::fs::OpenOptions::new().append(true).open(&f.0).unwrap();
    let snap = f.snapshot();
    let calls = Cell::new(0);
    let cancel = || {
        calls.set(calls.get() + 1);
        calls.get() > 1000
    };
    let opts = options(1, usize::MAX, 64);
    assert!(matches!(
        aggregate(snap.clone(), PROFILE, opts, &cancel),
        Err(PatternError::Cancelled)
    ));
    let retry = aggregate(snap.clone(), PROFILE, opts, &|| false).unwrap();
    assert_eq!(retry.groups(0..1).unwrap().next().unwrap().count, 400);
    calls.set(0);
    let writer = std::cell::RefCell::new(&mut writer);
    let mutate = || {
        calls.set(calls.get() + 1);
        if calls.get() == 1000 {
            writer.borrow_mut().write_all(b"x").unwrap();
        }
        false
    };
    assert!(matches!(
        aggregate(snap, PROFILE, opts, &mutate),
        Err(PatternError::Source(FileAccessError::StaleSnapshot { .. }))
    ));
    assert_eq!(retry.counts().events, 400);
}

#[test]
fn many_distinct_groups_stay_queryable_in_first_seen_order() {
    let f = Fixture::write(|w| {
        for i in 0..1500 {
            w.write_all(row("04", "WARN", "L", &format!("errorCode={i}")).as_bytes())
                .unwrap();
        }
    });
    let result = aggregate(
        f.snapshot(),
        PROFILE,
        options(1500, PatternBudget::bytes_for_patterns(1500).unwrap(), 4096),
        &|| false,
    )
    .unwrap();
    assert_eq!(result.len(), 1500);
    assert_eq!(result.counts().events, 1500);
    for (i, g) in result.groups(914..954).unwrap().enumerate() {
        assert_eq!(g.count, 1);
        assert_eq!(g.first.lines.start().get(), (914 + i) as u64);
    }
}

#[test]
fn change_in_the_final_control_callback_is_detected_before_publication() {
    use std::cell::RefCell;
    let file = Fixture::bytes(row("04", "ERROR", "L", "one").as_bytes());
    let writer = RefCell::new(
        std::fs::OpenOptions::new()
            .append(true)
            .open(&file.0)
            .unwrap(),
    );
    let snap = file.snapshot();
    let opts = options(1, usize::MAX, 19);
    let calls = Cell::new(0);
    let count = || {
        calls.set(calls.get() + 1);
        false
    };
    let first = aggregate(snap.clone(), PROFILE, opts, &count).unwrap();
    let last = calls.replace(0);
    let mutate_last = || {
        calls.set(calls.get() + 1);
        if calls.get() == last {
            writer.borrow_mut().write_all(b"x").unwrap();
        }
        false
    };
    assert!(matches!(
        aggregate(snap, PROFILE, opts, &mutate_last),
        Err(PatternError::Source(FileAccessError::StaleSnapshot { .. }))
    ));
    assert_eq!(calls.get(), last);
    assert_eq!(first.counts().eligible, 1);
}

use crate::{
    document::{Document, Profile, Sample},
    error::CommandError,
    session::{OpenJob, Progress, Sessions},
};
use faultsift_core::{patterns::PatternError, timeline::TimelineError};
use faultsift_file_access::{ByteOffset, FileAccessError, StaleReason, ValidationTarget};
use faultsift_java_parser::JavaParserError;
use faultsift_line_access::LineAccessError;
use std::{
    fs::{File, OpenOptions},
    io::{self, Write},
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

struct Fixture(PathBuf);
impl Fixture {
    fn new(bytes: &[u8]) -> Self {
        Self::with_suffix(bytes, "")
    }
    fn with_suffix(bytes: &[u8], suffix: &str) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-fs040-{}-{}{suffix}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        File::create_new(&path).unwrap().write_all(bytes).unwrap();
        Self(path)
    }
    fn document(&self) -> Document {
        Document::open(&self.0, Profile::SpringClassic, &OpenJob::default()).unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        std::fs::remove_file(&self.0).unwrap();
    }
}
fn row(minute: usize, logger: &str, message: &str) -> String {
    format!("1970-01-01 00:{minute:02}:00.000 ERROR 1 --- [main] {logger:40} : {message}\n")
}

fn check_error(error: CommandError, kind: &str, hint: &str) {
    let value = tauri::ipc::InvokeError::from(error).0;
    assert_eq!(value.as_object().unwrap().len(), 2);
    assert_eq!(value["kind"], kind);
    let message = value["message"].as_str().unwrap();
    assert!(message.contains(hint), "{message}");
    assert!(!message.contains("private"));
}

fn check_file_change(error: CommandError, message: &str) {
    let value = tauri::ipc::InvokeError::from(error).0;
    assert_eq!(value.as_object().unwrap().len(), 2);
    assert_eq!(value["kind"], "fileChanged");
    assert_eq!(value["message"], message);
}

#[test]
fn command_errors_distinguish_failed_reads_and_invalid_snapshots_without_leaking_details() {
    for (kind, hint) in [
        (io::ErrorKind::NotFound, "找不到"),
        (io::ErrorKind::PermissionDenied, "权限"),
    ] {
        let error = FileAccessError::OpenFailed {
            path: "private.log".into(),
            source: io::Error::new(kind, "private diagnostic"),
        };
        check_error(error.into(), "other", hint);
    }
    let read = FileAccessError::ReadFailed {
        offset: ByteOffset::new(0),
        source: io::Error::other("private diagnostic"),
    };
    check_error(read.into(), "retryable", "重试");
    check_file_change(
        StaleReason::Missing.into(),
        "原日志已移走或删除，请重新选择文件。",
    );
    let validation = FileAccessError::ValidationFailed {
        path: "private.log".into(),
        target: ValidationTarget::CurrentPath,
        source: io::Error::other("private diagnostic"),
    };
    check_file_change(
        validation.into(),
        "无法确认日志是否有变化，请检查访问权限并重新打开。",
    );
    let stale = FileAccessError::StaleSnapshot {
        reason: StaleReason::Replaced,
    };
    let parser = JavaParserError::LineAccess(LineAccessError::FileAccess(stale));
    let nested = TimelineError::Patterns(PatternError::Parser(parser));
    check_file_change(nested.into(), "日志文件已变化，请重新打开。");
}

#[test]
fn worker_errors_identify_the_selected_log_even_before_the_first_progress_sample() {
    let sessions = Sessions::default();
    for (request, reason, expected) in [
        (
            "ui:1",
            StaleReason::Missing,
            "本次选择的日志已移走或删除，请重新选择文件。",
        ),
        (
            "ui:2",
            StaleReason::Unverifiable,
            "无法确认本次选择的日志是否有变化，请检查访问权限并重新打开。",
        ),
        (
            "ui:3",
            StaleReason::Replaced,
            "本次选择的日志已变化，请重新打开。",
        ),
    ] {
        sessions.begin(request).unwrap();
        sessions.start(request).unwrap();
        let stale = FileAccessError::StaleSnapshot { reason };
        let parser = JavaParserError::LineAccess(LineAccessError::FileAccess(stale));
        let error = TimelineError::Patterns(PatternError::Parser(parser));
        check_file_change(sessions.finish(Err(error.into())).err().unwrap(), expected);
        assert!(sessions.recover(request, None).unwrap().is_none());
    }
}

fn check_analysis_error(error: TimelineError, expected: &str) {
    let value = tauri::ipc::InvokeError::from(CommandError::from(error)).0;
    assert_eq!(value.as_object().unwrap().len(), 2);
    assert_eq!(value["kind"], "other");
    assert_eq!(value["message"], expected);
}

#[test]
fn capacity_errors_report_only_the_limiting_resource_limit_and_advice() {
    use faultsift_core::{
        patterns::{BudgetFailure, BudgetResource},
        timeline::CapacityResource,
    };
    use faultsift_file_access::{ByteRange, FileSnapshot};
    use faultsift_line_access::{LineNumber, LineRange};

    let file = Fixture::new(row(0, "L", "limit").as_bytes());
    let snapshot = FileSnapshot::open(&file.0, Default::default()).unwrap();
    let generation = snapshot.generation();
    let event_bytes = ByteRange::new(ByteOffset::new(0), snapshot.len()).unwrap();
    let event_lines = LineRange::new(LineNumber::new(0), LineNumber::new(1)).unwrap();
    let timeline = |resource, limit| TimelineError::Capacity {
        resource,
        limit,
        generation,
        event_bytes,
        event_lines,
    };
    let patterns = |resource, limit, used, required| {
        TimelineError::Patterns(PatternError::BudgetExceeded(BudgetFailure {
            resource,
            limit,
            used,
            required,
            generation,
            event_bytes,
            event_lines,
        }))
    };
    check_analysis_error(
        timeline(CapacityResource::Buckets, 0),
        "时间线活跃分钟数达到容量上限（0 分钟），请选择时间范围更短的日志分片。",
    );
    check_analysis_error(
        timeline(CapacityResource::PatternBuckets, 23),
        "分钟与故障模式的不同组合达到容量上限（23 组），请选择时间范围更短的日志分片。",
    );
    check_analysis_error(
        patterns(BudgetResource::Patterns, 7, 7, 8),
        "故障模式种数达到容量上限（7 种），请选择包含较少故障模式的日志分片。",
    );
    check_analysis_error(
        patterns(BudgetResource::TableBytes, 1_048_579, 1_048_576, 1_048_832),
        "模式表容量上限为 1048579 字节，无法容纳更多模式。请选择包含较少故障模式的日志分片。",
    );
}

#[test]
fn allocation_failures_still_report_insufficient_memory() {
    for error in [
        TimelineError::Allocation,
        TimelineError::Patterns(PatternError::Allocation),
    ] {
        check_analysis_error(error, "可用内存不足，请释放内存后重试。");
    }
}

#[test]
fn truncation_during_a_source_read_permanently_invalidates_the_snapshot() {
    let file = Fixture::new(row(0, "L", "original").as_bytes());
    let writer = OpenOptions::new().write(true).open(&file.0).unwrap();
    let doc = file.document();
    doc.fresh().unwrap();
    writer.set_len(0).unwrap();
    let error = doc.evidence(0, Sample::First, 0).err().unwrap();
    check_error(error, "fileChanged", "重新打开");
    check_error(doc.fresh().unwrap_err(), "fileChanged", "重新打开");
}

#[test]
fn progress_belongs_only_to_the_pending_open_and_cancellation_wins_before_finish() {
    let sessions = Sessions::default();
    let file = Fixture::new(b"data\r\n");
    sessions.begin("ui:1").unwrap();
    let job = sessions.start("ui:1").unwrap();
    assert_eq!(sessions.progress("ui:1", true).unwrap(), None);
    let candidate = Document::open(&file.0, Profile::SpringClassic, &job).unwrap();
    assert_eq!(
        sessions.progress("ui:1", true).unwrap(),
        Some(Progress {
            scanned: "6".into(),
            total: "6".into(),
            name: Some(file.0.file_name().unwrap().to_str().unwrap().into()),
        })
    );
    assert_eq!(sessions.progress("ui:2", true).unwrap(), None);
    sessions.cancel("ui:1").unwrap();
    assert_eq!(sessions.progress("ui:1", true).unwrap(), None);
    assert!(sessions.finish(Ok(Some(candidate))).unwrap().is_none());
    sessions.begin("ui:2").unwrap();
    let second = sessions.start("ui:2").unwrap();
    assert_eq!(sessions.progress("ui:2", true).unwrap(), None);
    let name = "second.log".into();
    second.record(0, u64::MAX, &name);
    second.record(9007199254740993, u64::MAX, &name);
    sessions.cancel("ui:1").unwrap();
    assert_eq!(sessions.progress("ui:1", true).unwrap(), None);
    assert_eq!(
        sessions.progress("ui:2", true).unwrap(),
        Some(Progress {
            scanned: "9007199254740993".into(),
            total: "18446744073709551615".into(),
            name: Some("second.log".into()),
        })
    );
    assert!(sessions.finish(Err("failed".into())).is_err());
    assert_eq!(sessions.progress("ui:2", true).unwrap(), None);
}

#[test]
fn empty_file_progress_serializes_only_the_requested_basename_and_exact_counters() {
    let file = Fixture::with_suffix(b"", "-服务\u{202e}日志\u{202c}.log");
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    let job = sessions.start("ui:1").unwrap();
    let candidate = Document::open(&file.0, Profile::SpringClassic, &job).unwrap();
    let sample = |include_name| {
        tauri::ipc::InvokeError::from(sessions.progress("ui:1", include_name).unwrap().unwrap()).0
    };
    let named = sample(true);
    assert_eq!(named.as_object().unwrap().len(), 3);
    assert_eq!(named["name"], file.0.file_name().unwrap().to_str().unwrap());
    assert_eq!(named["scanned"], "0");
    assert_eq!(named["total"], "0");
    let counts = sample(false);
    assert_eq!(counts.as_object().unwrap().len(), 2);
    assert!(counts.get("name").is_none());
    assert_eq!(counts["scanned"], "0");
    assert_eq!(counts["total"], "0");
    assert_eq!(sample(true), named);
    let summary = sessions.finish(Ok(Some(candidate))).unwrap().unwrap();
    assert_eq!(
        tauri::ipc::InvokeError::from(summary).0["name"],
        named["name"]
    );
    assert_eq!(sessions.progress("ui:1", true).unwrap(), None);
}

#[test]
fn closed_log_uses_positioned_reads_through_evidence_navigation() {
    let log = row(0, "L", "closed");
    let file = Fixture::new(log.as_bytes());
    let doc = file.document();
    let diagnostics = doc.access_diagnostics();
    assert_eq!(
        diagnostics.backend(),
        faultsift_file_access::BackendKind::Buffered
    );
    assert_eq!(diagnostics.mapping_fallback_reason(), None);
    let evidence = doc.evidence(0, Sample::First, 0).unwrap();
    assert_eq!(evidence.bytes, log.as_bytes());
    assert_eq!(doc.access_diagnostics(), diagnostics);
}

#[test]
fn pages_filter_exact_bucket_and_link_to_global_first_last_samples() {
    let mut log = String::new();
    for n in 0..21 {
        log.push_str(&row(n, "L", &format!("code={n}")));
    }
    log.push_str(&row(20, "L", "code=0"));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let summary = tauri::ipc::InvokeError::from(d.summary("1".into())).0;
    assert!(summary.get("warnPeak").unwrap().is_null());
    assert_eq!(summary["errorPeak"]["page"], 1);
    assert_eq!(summary["errorPeak"]["start"], 1200);
    assert_eq!(summary["errorPeak"]["count"], "2");
    assert_eq!(d.buckets(0).unwrap().rows.len(), 16);
    assert_eq!(d.buckets(1).unwrap().rows.len(), 5);
    check_error(d.buckets(usize::MAX).err().unwrap(), "other", "页码");
    let p = d.groups(None, 0).unwrap();
    assert_eq!(p.rows.len(), 20);
    assert_eq!(p.total, 21);
    assert_eq!(d.groups(None, 1).unwrap().rows[0].index, 20);
    assert!(d.groups(None, 2).is_err());
    assert!(d.groups(Some(59), 0).is_err());
    assert!(d.groups(Some(3600), 0).is_err());
    let scoped = d.groups(Some(1200), 0).unwrap();
    assert_eq!(scoped.total, 2);
    let first = d.evidence(scoped.rows[0].index, Sample::First, 0).unwrap();
    let last = d.evidence(scoped.rows[0].index, Sample::Last, 0).unwrap();
    assert_eq!(first.first_line, "1");
    assert_eq!(last.first_line, "22");
    assert_eq!(
        &first.bytes[first.selected_start..first.selected_end],
        row(0, "L", "code=0").as_bytes()
    );
    assert!(d.evidence(usize::MAX, Sample::First, 0).is_err());
}

#[test]
fn pattern_preview_minute_follows_the_first_message_in_file_order_in_every_scope() {
    let log = [
        row(7, "L", "failed orderId=101"),
        row(0, "L", "failed orderId=202"),
        row(9, "L", "failed orderId=303"),
        row(0, "A", "untimed first").replace("1970-01-01", "1970-02-30"),
        row(0, "A", "untimed first"),
        row(0, "B", "epoch"),
    ]
    .concat();
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    for scope in [None, Some(0), Some(7 * 60)] {
        let page = tauri::ipc::InvokeError::from(d.groups(scope, 0).unwrap()).0;
        let rows = &page["rows"];
        assert_eq!(rows[0]["message"], "failed orderId=101");
        assert_eq!(rows[0]["firstMinute"], 7 * 60);
        assert_eq!(rows[0]["count"], if scope.is_some() { "1" } else { "3" });
        assert_eq!(rows[0]["global"], "3");
        if scope == Some(0) {
            assert!(rows[1].get("firstMinute").unwrap().is_null());
            assert_eq!(rows[2]["firstMinute"], 0);
        }
    }
}

#[test]
fn timeline_predecessors_follow_occupied_minutes_across_pages_in_time_order() {
    let mut log = row(50, "L", "late").repeat(2);
    log.push_str(&row(20, "L", "started").replace("ERROR", " INFO"));
    log.push_str(&row(30, "L", "bad time").replace("1970-01-01", "1970-02-30"));
    for minute in (0..15).rev() {
        log.push_str(&row(minute, "L", "failed"));
    }
    log.push_str(&row(58, "A", "earliest").replace("1970-01-01 00", "1969-12-31 23"));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = |n| tauri::ipc::InvokeError::from(d.buckets(n).unwrap()).0;
    let second = page(1);
    assert_eq!(second["total"], 17);
    assert_eq!(second["rows"].as_array().unwrap().len(), 1);
    assert_eq!(second["rows"][0]["start"], 50 * 60);
    assert_eq!(second["rows"][0]["previous"], 14 * 60);
    assert_eq!(second["rows"][0]["error"], "2");
    let first = page(0);
    let rows = first["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 16);
    assert!(rows[0].get("previous").unwrap().is_null());
    assert_eq!(rows[1]["previous"], -120);
    for pair in rows.windows(2) {
        assert_eq!(pair[1]["previous"], pair[0]["start"]);
    }
    let empty = Fixture::new(b"");
    assert!(empty.document().buckets(0).unwrap().rows.is_empty());
}

#[test]
fn adjacent_minutes_distinguish_pattern_occurrences_from_distinct_groups() {
    let log = [
        row(0, "A", "failed").repeat(2),
        row(1, "", "missing logger"),
        row(2, "A", "failed"),
        row(2, "B", "failed"),
    ]
    .concat();
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.buckets(0).unwrap()).0;
    assert_eq!(page["total"], 3);
    assert_eq!(page["rows"][1]["error"], "1");
    for (index, occurrences, groups) in [(0, "2", 1), (1, "0", 0), (2, "2", 2)] {
        let bucket = &page["rows"][index];
        assert_eq!(bucket["patterns"], occurrences);
        assert_eq!(bucket["groups"], groups);
        let scoped = d.groups(Some(index as i64 * 60), 0).unwrap();
        assert_eq!(scoped.total, groups);
        let reply = tauri::ipc::InvokeError::from(scoped).0;
        assert!(reply.get("mostFrequent").unwrap().is_null());
    }
    let global = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    assert!(global.get("mostFrequent").unwrap().is_null());
    assert!(page.get("mostFrequent").is_none());
}

#[test]
fn global_pattern_target_is_absent_without_competing_groups_and_a_repeat() {
    for log in [
        String::new(),
        row(0, "a", "same").repeat(3),
        row(0, "a", "one") + &row(0, "b", "two"),
    ] {
        let file = Fixture::new(log.as_bytes());
        let summary = tauri::ipc::InvokeError::from(file.document().summary("1".into())).0;
        assert!(summary.get("globalMostFrequent").unwrap().is_null());
    }
}

#[test]
fn global_pattern_target_includes_untimed_ties_and_survives_recovery() {
    let mut log = row(1, "minute", "failed").repeat(2);
    for n in 1..=40 {
        let line = row(1, &format!("other{n}"), "failed");
        if n == 20 {
            log.push_str(&line.replace("1970-01-01", "1970-02-30").repeat(3));
        } else {
            log.push_str(&line);
        }
    }
    log.push_str(&row(2, "other40", "failed").repeat(2));
    let file = Fixture::new(log.as_bytes());
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    sessions.start("ui:1").unwrap();
    let summary = sessions.finish(Ok(Some(file.document()))).unwrap().unwrap();
    let recovered = sessions.recover("ui:1", None).unwrap().unwrap();
    for value in [summary, recovered] {
        let summary = tauri::ipc::InvokeError::from(value).0;
        let target = &summary["globalMostFrequent"];
        assert_eq!(target["index"], 20);
        assert_eq!(target["page"], 1);
        assert_eq!(target["count"], "3");
        assert_eq!(target["tied"], true);
    }
    let d = sessions.current("1").unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 1).unwrap()).0;
    assert_eq!(page["rows"][0]["logger"], "other20");
    assert_eq!(page["rows"][0]["count"], "3");
    assert!(page["mostFrequent"].is_null());
    let minute = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    assert_eq!(minute["mostFrequent"]["index"], 0);
    assert_eq!(minute["mostFrequent"]["count"], "2");
    assert_eq!(minute["mostFrequent"]["tied"], false);
}

#[test]
fn most_frequent_uses_minute_counts_and_keeps_the_first_of_a_cross_page_tie() {
    let mut log = row(1, "global", "failed").repeat(5);
    log.push_str(&row(0, "global", "failed"));
    log.push_str(&row(0, "first", "failed").repeat(2));
    for n in 2..20 {
        log.push_str(&row(0, &format!("other{n}"), "failed"));
    }
    log.push_str(&row(0, "second", "failed").repeat(2));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = |n| tauri::ipc::InvokeError::from(d.groups(Some(0), n).unwrap()).0;
    let first = page(0);
    let second = page(1);
    assert_eq!(first["rows"][0]["global"], "6");
    assert_eq!(first["rows"][0]["count"], "1");
    assert_eq!(second["rows"][0]["count"], "2");
    let target = &first["mostFrequent"];
    assert_eq!(target, &second["mostFrequent"]);
    assert_eq!(target["index"], 1);
    assert_eq!(target["page"], 0);
    assert_eq!(target["count"], "2");
    assert_eq!(target["tied"], true);
}

#[test]
fn activity_uses_global_group_identity_and_preserves_file_order_samples() {
    let invalid = row(0, "A", "same").replace("1970-01-01", "1970-02-30");
    let log = [
        row(5, "B", "other"),
        row(9, "A", "same"),
        invalid.clone(),
        row(0, "A", "same").repeat(2),
        invalid.replace("same", "untimed"),
    ]
    .concat();
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let index = d.groups(Some(540), 0).unwrap().rows[0].index;
    assert_eq!(index, 1);
    let activity = tauri::ipc::InvokeError::from(d.pattern_activity(index).unwrap()).0;
    assert_eq!(activity["activeMinutes"], 2);
    assert_eq!(activity["untimed"], "1");
    assert_eq!(activity["range"]["first"]["start"], 0);
    assert_eq!(activity["range"]["last"]["start"], 540);
    assert_eq!(activity["range"]["firstCount"], "2");
    assert_eq!(activity["range"]["lastCount"], "1");
    assert_eq!(activity["range"]["peak"], activity["range"]["first"]);
    assert_eq!(activity["range"]["count"], "2");
    assert_eq!(d.evidence(index, Sample::First, 0).unwrap().first_line, "2");
    assert_eq!(d.evidence(index, Sample::Last, 0).unwrap().first_line, "5");
    let untimed = tauri::ipc::InvokeError::from(d.pattern_activity(2).unwrap()).0;
    assert_eq!(untimed["activeMinutes"], 0);
    assert_eq!(untimed["untimed"], "1");
    assert!(untimed.get("range").unwrap().is_null());
    check_error(
        d.pattern_activity(usize::MAX).err().unwrap(),
        "other",
        "模式编号超出范围",
    );
}

#[test]
fn activity_counts_match_a_last_minute_peak_and_a_single_active_minute() {
    let mut log = String::new();
    for n in 0..20 {
        log.push_str(&row(40, &format!("other{n}"), "failed"));
    }
    log.push_str(&row(40, "target", "failed").repeat(3));
    log.push_str(&row(1, "target", "failed"));
    log.push_str(&row(40, "single", "failed").repeat(2));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.groups(Some(40 * 60), 1).unwrap()).0;
    let activity = |index| tauri::ipc::InvokeError::from(d.pattern_activity(index).unwrap()).0;
    let range = &activity(20)["range"];
    assert_eq!(range["firstCount"], "1");
    assert_eq!(range["lastCount"], "3");
    assert_eq!(range["last"]["patternPage"], 1);
    assert_eq!(range["lastCount"], page["rows"][0]["count"]);
    assert_eq!(range["peak"], range["last"]);
    assert_eq!(range["count"], range["lastCount"]);
    let single = &activity(21)["range"];
    assert_eq!(single["first"], single["last"]);
    assert_eq!(single["peak"], single["first"]);
    assert_eq!(single["count"], "2");
    assert_eq!(single["firstCount"], single["count"]);
    assert_eq!(single["lastCount"], single["count"]);
}

#[test]
fn activity_targets_resolve_sparse_pages_and_minute_local_group_positions() {
    let mut log = String::new();
    for n in 0..20 {
        log.push_str(&row(1, &format!("other{n}"), "failed"));
        log.push_str(&row(46, &format!("active{n}"), "failed"));
    }
    for minute in (2..=28).step_by(2) {
        log.push_str(&row(minute, "other0", "failed"));
    }
    log.push_str(&row(46, "target", "failed").repeat(3));
    log.push_str(&row(59, "target", "failed").repeat(2));
    log.push_str(&row(59, "unrelated", "failed").repeat(4));
    log.push_str(&row(59, "target", "failed").replace("1970-01-01", "1970-02-30"));
    log.push_str(&row(59, "target", "failed").replace("1970-01-01 00", "1969-12-31 23"));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let index = d.groups(None, 2).unwrap().rows[0].index;
    assert_eq!(index, 40);
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(46 * 60), 0).unwrap()).0;
    let target = &scoped["mostFrequent"];
    assert_eq!(target["index"], index);
    assert_eq!(target["page"], 1);
    assert_eq!(target["count"], "3");
    assert_eq!(target["tied"], false);
    let activity = tauri::ipc::InvokeError::from(d.pattern_activity(index).unwrap()).0;
    assert_eq!(activity["range"]["count"], "3");
    assert_eq!(activity["untimed"], "1");
    // In file order the first sample is at the peak, and the last is before the epoch.
    for (sample, key) in [(Sample::First, "peak"), (Sample::Last, "first")] {
        let evidence = tauri::ipc::InvokeError::from(d.evidence(index, sample, 0).unwrap()).0;
        assert_eq!(evidence["sampleMinute"], activity["range"][key]);
    }
    let neighbors =
        |start| tauri::ipc::InvokeError::from(d.pattern_neighbors(index, start).unwrap()).0;
    let first = neighbors(-60);
    assert!(first.get("previous").unwrap().is_null());
    assert_eq!(first["count"], "1");
    assert_eq!(first["globalPage"], 2);
    let peak = neighbors(46 * 60);
    assert_eq!(peak["count"], "3");
    let last = neighbors(59 * 60);
    assert_eq!(last["count"], "2");
    assert!(last.get("next").unwrap().is_null());
    for (neighbor, key, count) in [
        (&first["next"], "peak", "3"),
        (&peak["previous"], "first", "1"),
        (&peak["next"], "last", "2"),
        (&last["previous"], "peak", "3"),
    ] {
        let mut expected = activity["range"][key].clone();
        assert!(expected.get("count").is_none());
        expected["count"] = count.into();
        assert_eq!(neighbor, &expected);
    }
    check_error(
        d.pattern_neighbors(index, 60).err().unwrap(),
        "other",
        "没有此模式",
    );
    for (key, count_key, start, timeline_page, pattern_page, occurrences, distinct) in [
        ("first", "firstCount", -60, 0, 0, "1", 1),
        ("peak", "count", 46 * 60, 1, 1, "23", 21),
        ("last", "lastCount", 59 * 60, 1, 0, "6", 2),
    ] {
        let target = &activity["range"][key];
        assert_eq!(target["start"], start);
        assert_eq!(target["timelinePage"], timeline_page);
        assert_eq!(target["patternPage"], pattern_page);
        let buckets = tauri::ipc::InvokeError::from(d.buckets(timeline_page).unwrap()).0;
        let bucket = buckets["rows"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["start"] == start)
            .unwrap();
        let groups = d.groups(Some(start), pattern_page).unwrap();
        assert_eq!(bucket["groups"], groups.total);
        assert_eq!(bucket["groups"], distinct);
        assert_eq!(bucket["patterns"], occurrences);
        assert_eq!(groups.rows[0].index, index);
        let scoped = tauri::ipc::InvokeError::from(groups).0;
        assert_eq!(activity["range"][count_key], scoped["rows"][0]["count"]);
    }
}

#[test]
fn minute_lookup_returns_only_exact_or_adjacent_occupied_rows_across_pages() {
    let mut log = String::new();
    for minute in (0..=30).rev().step_by(2) {
        log.push_str(&row(minute, "L", "failed"));
    }
    log.push_str(&row(59, "L", "failed").replace("1970-01-01 00", "1969-12-31 23"));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let locate = |start| tauri::ipc::InvokeError::from(d.locate_minute(start).unwrap()).0;
    for (start, page) in [(-60, 0), (0, 0), (28 * 60, 0), (30 * 60, 1)] {
        let hit = locate(start);
        assert_eq!(hit["exact"]["start"], start);
        assert_eq!(hit["exact"]["page"], page);
        assert!(hit.get("previous").unwrap().is_null());
        assert!(hit.get("next").unwrap().is_null());
    }
    let gap = locate(29 * 60);
    assert!(gap.get("exact").unwrap().is_null());
    assert_eq!(gap["previous"], locate(28 * 60)["exact"]);
    assert_eq!(gap["next"], locate(30 * 60)["exact"]);
    let before = locate(i64::MIN / 60 * 60);
    assert!(before.get("previous").unwrap().is_null());
    assert_eq!(before["next"], locate(-60)["exact"]);
    let after = locate(i64::MAX / 60 * 60);
    assert_eq!(after["previous"], locate(30 * 60)["exact"]);
    assert!(after.get("next").unwrap().is_null());
    for start in [-1, 1, 61] {
        check_error(d.locate_minute(start).err().unwrap(), "other", "整分钟");
    }
}

#[test]
fn summary_identifies_the_profile_used_to_parse_the_document() {
    for (profile, name, log) in [
        (
            Profile::SpringModern,
            "springModern",
            format!(
                "1970-01-01T00:00:00.000Z ERROR [ctx] 1 --- [app] [main] {:40} : failed",
                "L"
            ),
        ),
        (
            Profile::SpringClassic,
            "springClassic",
            row(0, "L", "failed"),
        ),
        (
            Profile::Logback,
            "logback",
            "1970-01-01 00:00:00,000 [main] ERROR L - failed".into(),
        ),
        (
            Profile::Log4j2,
            "log4j2",
            "1970-01-01 00:00:00.000 [main] ERROR L - failed".into(),
        ),
    ] {
        let file = Fixture::new(log.as_bytes());
        let doc = Document::open(&file.0, profile, &OpenJob::default()).unwrap();
        let summary = tauri::ipc::InvokeError::from(doc.summary("1".into())).0;
        assert_eq!(summary["profile"], name);
        assert_eq!(summary["noHeaders"], false, "{name}");
        assert_eq!(summary["invalid"], "0", "{name}");
        assert_eq!(summary["groups"], 1, "{name}");
        assert_eq!(summary["grouping"]["eligible"], "1", "{name}");
    }
}

#[test]
fn displayed_profile_examples_link_one_warn_to_the_complete_source_sample() {
    // 2026-09-03 10:15 on the selected profile's time axis.
    const MINUTE: i64 = 1_788_430_500;
    let spring = "com.example.orders.PaymentTimeoutHandler";
    let cases = [
        (Profile::SpringModern, "springModern", true, spring),
        (Profile::SpringClassic, "springClassic", false, spring),
        (Profile::Logback, "logback", false, "Pay"),
        (Profile::Log4j2, "log4j2", false, "Pay"),
    ];
    let examples = include_str!("../../src/test/profile-examples.txt").lines();
    assert_eq!(examples.clone().count(), cases.len());
    for ((profile, name, utc, logger), line) in cases.into_iter().zip(examples) {
        for ending in ["\n", "\r\n", ""] {
            let log = format!("{line}{ending}");
            let file = Fixture::new(log.as_bytes());
            let doc = Document::open(&file.0, profile, &OpenJob::default()).unwrap();
            let summary = tauri::ipc::InvokeError::from(doc.summary("1".into())).0;
            assert_eq!(summary["profile"], name);
            assert_eq!(summary["utc"], utc, "{name}");
            assert_eq!(summary["events"], "1", "{name}");
            assert_eq!(summary["groups"], 1, "{name} {ending:?}");
            assert_eq!(summary["noHeaders"], false, "{name}");

            let buckets = tauri::ipc::InvokeError::from(doc.buckets(0).unwrap()).0;
            assert_eq!(buckets["total"], 1, "{name}");
            let bucket = &buckets["rows"][0];
            assert_eq!(bucket["start"], MINUTE);
            assert_eq!(bucket["warn"], "1");
            assert_eq!(bucket["error"], "0");
            assert_eq!(bucket["patterns"], "1");

            let groups = tauri::ipc::InvokeError::from(doc.groups(Some(MINUTE), 0).unwrap()).0;
            assert_eq!(groups["total"], 1);
            let group = &groups["rows"][0];
            assert_eq!(group["index"], 0);
            assert_eq!(group["count"], "1");
            assert_eq!(group["logger"], logger);
            assert_eq!(group["message"], "timeout");

            let sample = doc.evidence(0, Sample::First, 0).unwrap();
            assert_eq!(sample.bytes, log.as_bytes());
            assert_eq!(sample.sample_start, "0");
            assert_eq!(sample.sample_end, log.len().to_string());
            assert_eq!(sample.selected_start..sample.selected_end, 0..log.len());
        }
    }
}

#[test]
fn summary_flags_only_nonempty_all_fallback_results() {
    let info = row(0, "L", "started").replace("ERROR", " INFO");
    let malformed = info.replace("1970-01-01", "1970-02-30");
    let mixed = format!("preamble\r\n{info}");
    for (log, events, missing, invalid, no_headers) in [
        ("", "0", "0", "0", false),
        ("unrecognized\r\nmore", "1", "1", "0", true),
        (&info, "1", "0", "0", false),
        (&malformed, "1", "0", "1", false),
        (&mixed, "2", "1", "0", false),
    ] {
        let file = Fixture::new(log.as_bytes());
        let summary = tauri::ipc::InvokeError::from(file.document().summary("1".into())).0;
        assert_eq!(summary["profile"], "springClassic");
        assert_eq!(summary["groups"], 0);
        assert_eq!(summary["grouping"]["eligible"], "0", "{log}");
        assert_eq!(summary["grouping"]["fallback"], missing, "{log}");
        assert!(summary.get("patternPeak").unwrap().is_null());
        assert_eq!(summary["events"], events, "{log}");
        assert_eq!(summary["missing"], missing, "{log}");
        assert_eq!(summary["invalid"], invalid, "{log}");
        for field in ["missingSeries", "invalidSeries"] {
            assert_eq!(summary[field]["warn"], "0", "{log}");
            assert_eq!(summary[field]["error"], "0", "{log}");
            assert_eq!(summary[field]["patterns"], "0", "{log}");
        }
        assert_eq!(summary["noHeaders"], no_headers, "{log}");
    }
}

#[test]
fn untimed_series_overlap_without_contributing_to_buckets_or_peaks() {
    let warning = row(1, "A", "warning").replace("ERROR", " WARN");
    let failure = row(1, "B", "failure");
    let invalid = [
        warning.clone(),
        failure.repeat(2),
        row(1, "A\tB", "invalid logger"),
        row(1, "C", "exception\njava.lang.Exception").replace("ERROR", " INFO"),
        row(1, "D", "ordinary").replace("ERROR", " INFO"),
    ]
    .concat()
    .replace("1970-01-01", "1970-02-30");
    for timed in [false, true] {
        let log = if timed {
            format!("preamble\n{invalid}{warning}{failure}")
        } else {
            invalid.clone()
        };
        let file = Fixture::new(log.as_bytes());
        let doc = file.document();
        let summary = tauri::ipc::InvokeError::from(doc.summary("1".into())).0;
        assert_eq!(summary["missing"], if timed { "1" } else { "0" });
        assert_eq!(summary["missingSeries"]["warn"], "0");
        assert_eq!(summary["missingSeries"]["error"], "0");
        assert_eq!(summary["missingSeries"]["patterns"], "0");
        assert_eq!(summary["invalid"], "6");
        assert_eq!(summary["invalidSeries"]["warn"], "1");
        assert_eq!(summary["invalidSeries"]["error"], "3");
        assert_eq!(summary["invalidSeries"]["patterns"], "4");
        assert_eq!(summary["groups"], 3);
        assert_eq!(
            summary["grouping"]["eligible"],
            if timed { "6" } else { "4" }
        );
        assert_eq!(doc.buckets(0).unwrap().total, usize::from(timed));
        for (field, count) in [("warnPeak", "1"), ("errorPeak", "1"), ("patternPeak", "2")] {
            if timed {
                assert_eq!(summary[field]["count"], count);
            } else {
                assert!(summary.get(field).unwrap().is_null());
            }
        }
    }
}

#[test]
fn summary_grouping_accounts_for_each_event_once_including_untimed_repeats() {
    let info = |logger, message| row(1, logger, message).replace("ERROR", " INFO");
    let log = [
        "unheaded\r\nmore\r\n".to_owned(),
        row(0, "L", "failure").repeat(2),
        row(1, "L", "failure").replace("1970-01-01", "1970-02-30"),
        info("L", "exception\njava.lang.IllegalStateException: failed"),
        info("L", "normal").repeat(2),
        info("", "empty without failure evidence"),
        info("A\tB", "invalid without failure evidence"),
        row(2, "A\tB", "invalid with severity").replace("ERROR", " WARN"),
    ]
    .concat();
    let file = Fixture::new(log.as_bytes());
    let doc = file.document();
    let summary = tauri::ipc::InvokeError::from(doc.summary("1".into())).0;
    assert_eq!(summary["events"], "10");
    assert_eq!(summary["groups"], 2);
    assert_eq!(summary["invalid"], "1");
    let counts = &summary["grouping"];
    assert_eq!(counts["eligible"], "4");
    assert_eq!(counts["fallback"], "1");
    assert_eq!(counts["missingLogger"], "0");
    assert_eq!(counts["emptyLogger"], "1");
    assert_eq!(counts["invalidLogger"], "2");
    assert_eq!(counts["noFailureEvidence"], "2");
}

#[test]
fn grouping_preserves_exact_decimal_counts_including_missing_logger() {
    let grouping = crate::document::Grouping::from(faultsift_core::patterns::AggregateCounts {
        events: u64::MAX,
        eligible: u64::MAX - 15,
        fallback: 1,
        missing_logger: 2,
        empty_logger: 3,
        invalid_logger: 4,
        no_failure_evidence: 5,
    });
    let counts = tauri::ipc::InvokeError::from(grouping).0;
    assert_eq!(counts["eligible"], "18446744073709551600");
    assert_eq!(counts["fallback"], "1");
    assert_eq!(counts["missingLogger"], "2");
    assert_eq!(counts["emptyLogger"], "3");
    assert_eq!(counts["invalidLogger"], "4");
    assert_eq!(counts["noFailureEvidence"], "5");
}

#[test]
fn peak_summary_uses_sparse_pages_for_severities_and_pattern_occurrences() {
    let mut log = String::new();
    for minute in (0..34).step_by(2) {
        log.push_str(&row(minute, "L", "failed"));
    }
    log.push_str(&row(32, "L", "failed"));
    log.push_str(&row(30, "L", "warning").replace("ERROR", " WARN"));
    log.push_str(
        &row(51, "L", "failure\njava.lang.IllegalStateException")
            .replace("ERROR", " INFO")
            .repeat(3),
    );
    let file = Fixture::new(log.as_bytes());
    let summary = tauri::ipc::InvokeError::from(file.document().summary("1".into())).0;
    assert_eq!(summary["errorPeak"]["page"], 1);
    assert_eq!(summary["errorPeak"]["start"], 32 * 60);
    assert_eq!(summary["errorPeak"]["count"], "2");
    assert_eq!(summary["warnPeak"]["page"], 0);
    assert_eq!(summary["warnPeak"]["start"], 30 * 60);
    assert_eq!(summary["warnPeak"]["count"], "1");
    assert_eq!(summary["patternPeak"]["page"], 1);
    assert_eq!(summary["patternPeak"]["start"], 51 * 60);
    assert_eq!(summary["patternPeak"]["count"], "3");
}

#[test]
fn evidence_counts_the_sample_pattern_in_its_own_minute_even_in_distant_context() {
    let mut log = row(30, "other", "failed").repeat(5);
    log.push_str(&row(30, "target", "failed").repeat(2));
    // Separate both samples by a timeline page and more than one source page.
    for minute in 1..=16 {
        log.push_str(&row(minute, "other", "failed").repeat(8));
    }
    log.push_str(&row(0, "target", "failed"));
    log.push_str(&row(10, "target", "failed").repeat(4));
    log.push_str(&row(59, "target", "failed"));
    log.push_str(&row(2, "target", "failed").replace("1970-01-01", "1970-02-30"));
    log.push_str(&row(2, "target", "failed").repeat(3));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let index = d.groups(None, 0).unwrap().rows[1].index;
    for (sample, start, page, count, offset) in [
        (Sample::First, 30 * 60, 1, "2", log.len() - 1),
        (Sample::Last, 2 * 60, 0, "3", 0),
    ] {
        let scoped = tauri::ipc::InvokeError::from(d.groups(Some(start), 0).unwrap()).0;
        assert_eq!(scoped["rows"][1]["index"], index);
        assert_eq!(scoped["rows"][1]["count"], count);
        let evidence = tauri::ipc::InvokeError::from(d.evidence(index, sample, 0).unwrap()).0;
        assert_eq!(evidence["sampleMinute"]["start"], start);
        assert_eq!(evidence["sampleMinute"]["timelinePage"], page);
        assert_eq!(evidence["sampleMinuteCount"], count);
        let located = d
            .source_at_byte(index, sample, &offset.to_string())
            .unwrap();
        assert_ne!(located.page, 0);
        let context = tauri::ipc::InvokeError::from(located.evidence).0;
        assert_eq!(context["sampleMinute"], evidence["sampleMinute"]);
        assert_eq!(context["sampleMinuteCount"], count);
    }
}

#[test]
fn evidence_uses_the_selected_offset_timestamp_and_keeps_invalid_time_unavailable() {
    let log = [
        "1970-01-01T00:59:59.999+01:00",
        "1969-12-31T23:59:00.000Z",
        "1970-01-01T01:00:00.000+01:00",
        "1970-01-01T00:00:59.999Z",
        "1970-02-30T01:00:00.000+01:00",
    ]
    .map(|t| {
        format!(
            "{t} ERROR [ctx] 1 --- [app] [worker] {:40} : message\n",
            "L"
        )
    })
    .concat();
    let f = Fixture::new(log.as_bytes());
    let d = Document::open(&f.0, Profile::SpringModern, &OpenJob::default()).unwrap();
    let location = tauri::ipc::InvokeError::from(d.locate_minute(-60).unwrap()).0;
    assert_eq!(location["exact"]["start"], -60);
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(0), 0).unwrap()).0;
    assert_eq!(scoped["rows"][0]["firstMinute"], -60);
    let activity = tauri::ipc::InvokeError::from(d.pattern_activity(0).unwrap()).0;
    assert_eq!(activity["untimed"], "1");
    assert_eq!(activity["range"]["firstCount"], "2");
    assert_eq!(activity["range"]["lastCount"], "2");
    assert_eq!(activity["range"]["peak"]["start"], -60);
    let neighbors = tauri::ipc::InvokeError::from(d.pattern_neighbors(0, -60).unwrap()).0;
    assert_eq!(neighbors["next"]["start"], 0);
    assert_eq!(neighbors["next"]["count"], "2");
    let first = tauri::ipc::InvokeError::from(d.evidence(0, Sample::First, 0).unwrap()).0;
    assert_eq!(first["sampleMinute"]["start"], -60);
    assert_eq!(first["sampleMinuteCount"], "2");
    assert_eq!(first["sampleTime"], "1970-01-01 00:59:59.999 UTC+01:00");
    let last = tauri::ipc::InvokeError::from(d.evidence(0, Sample::Last, 0).unwrap()).0;
    for key in ["sampleTime", "sampleMinute", "sampleMinuteCount"] {
        assert!(last.get(key).unwrap().is_null());
    }
}

#[test]
fn sample_clock_preserves_fraction_and_signed_offset_across_utc_date_changes() {
    for (header, clock, minute) in [
        (
            "1970-01-01T00:00:02.007+05:45",
            "1970-01-01 00:00:02.007 UTC+05:45",
            -20700,
        ),
        (
            "1969-12-31T23:45:02.030-00:30",
            "1969-12-31 23:45:02.030 UTC-00:30",
            900,
        ),
        (
            "1970-01-01T00:00:00.000Z",
            "1970-01-01 00:00:00.000 UTC+00:00",
            0,
        ),
        (
            "1970-01-01T00:00:00.000-00:00",
            "1970-01-01 00:00:00.000 UTC+00:00",
            0,
        ),
    ] {
        let log = format!(
            "{header} ERROR [ctx] 1 --- [app] [worker] {:40} : message\n",
            "L"
        );
        let f = Fixture::new(log.as_bytes());
        let d = Document::open(&f.0, Profile::SpringModern, &OpenJob::default()).unwrap();
        let data = tauri::ipc::InvokeError::from(d.evidence(0, Sample::First, 0).unwrap()).0;
        assert_eq!(data["sampleTime"], clock);
        assert_eq!(data["sampleMinute"]["start"], minute);
    }
}

#[test]
fn evidence_end_page_is_relative_to_each_sample_and_excludes_following_context() {
    let mut file = b"preamble\n".to_vec();
    let first_start = file.len();
    file.extend_from_slice(row(0, "L", "same").as_bytes());
    file.resize(first_start + 8191, b'a');
    file.push(b'\n');
    let last_start = file.len();
    file.extend_from_slice(row(1, "L", "same").as_bytes());
    file.resize(last_start + 8191, b'a');
    file.extend_from_slice(b"\r\n");
    let last_end = file.len();
    let following = row(2, "M", "next");
    file.extend_from_slice(following.as_bytes());

    let f = Fixture::new(&file);
    let d = f.document();
    let first = d.evidence(0, Sample::First, 0).unwrap();
    assert_eq!(first.sample_end_page, 0);
    assert_eq!(first.selected_end, 8192);
    assert!(first.next);
    let last = d.evidence(0, Sample::Last, 0).unwrap();
    assert_eq!(tauri::ipc::InvokeError::from(last).0["sampleEndPage"], 1);
    // Both context pages contain the other sample's header.
    for (sample, page, minute, start, end) in [
        (Sample::First, 1, 0, first_start, last_start),
        (Sample::Last, -1, 60, last_start, last_end),
    ] {
        let context = tauri::ipc::InvokeError::from(d.evidence(0, sample, page).unwrap()).0;
        assert_eq!(context["sampleMinute"]["start"], minute);
        assert_eq!(
            context["sampleTime"],
            format!("1970-01-01 00:{:02}:00.000", minute / 60)
        );
        assert_eq!(context["sampleStart"], start.to_string());
        assert_eq!(context["sampleEnd"], end.to_string());
        assert_eq!(context["selectedStart"], context["selectedEnd"]);
    }
    let tail = d.evidence(0, Sample::Last, 1).unwrap();
    assert_eq!(tail.sample_start, last_start.to_string());
    assert_eq!(tail.sample_end, last_end.to_string());
    assert_eq!(&tail.bytes[tail.selected_start..tail.selected_end], b"\n");
    assert_eq!(&tail.bytes[tail.selected_end..], following.as_bytes());
}

#[test]
fn source_at_byte_rejects_noncanonical_or_out_of_file_addresses() {
    let log = row(0, "L", "failed");
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    for bad in [
        "",
        "00",
        "01",
        " 1",
        "1 ",
        "1\n",
        "-0",
        "+1",
        "２",
        "1e1",
        "1.0",
        "18446744073709551616",
        &"9".repeat(1000),
        &log.len().to_string(),
    ] {
        let error = d.source_at_byte(0, Sample::First, bad).err().unwrap();
        check_error(error, "other", "字节偏移");
    }
    let error = d
        .source_at_byte(usize::MAX, Sample::Last, "0")
        .err()
        .unwrap();
    check_error(error, "other", "模式编号");
}

#[test]
fn source_at_byte_matches_paging_for_both_samples_and_shifted_context() {
    let mut file = b"p\n".to_vec(); // The first cut has fewer than four preceding bytes.
    let start = file.len();
    let first_edge = start + 8192;
    let second_edge = start + 2 * 8192;
    let last = start + 3 * 8192;
    file.extend_from_slice(row(0, "L", "same").as_bytes());
    file.resize(first_edge - 3, b'a');
    file.extend_from_slice("🗼".as_bytes());
    file.resize(second_edge - 2, b'b');
    file.extend_from_slice(b"\xe2\x82!"); // malformed, so the boundary stays put
    file.resize(last - 1, b'c');
    file.push(b'\n');
    file.extend_from_slice(row(1, "L", "same").as_bytes());
    let f = Fixture::new(&file);
    let d = f.document();
    let crosses = |at: usize| at > 0 && at < file.len() && file[at - 1] != b'\n';
    for (offset, first_page) in [
        (0, -1),
        (start, 0),
        (first_edge - 4, 0),
        (first_edge - 3, 1),
        (first_edge - 2, 1),
        (first_edge - 1, 1),
        (first_edge, 1),
        (second_edge - 2, 1),
        (second_edge - 1, 1),
        (second_edge, 2),
        (last - 1, 2),
        (last, 3),
        (file.len() - 1, 3),
    ] {
        for (sample, page) in [(Sample::First, first_page), (Sample::Last, first_page - 3)] {
            let found = d.source_at_byte(0, sample, &offset.to_string()).unwrap();
            assert_eq!(found.page, page, "byte {offset}");
            let from = found.evidence.start.parse::<usize>().unwrap();
            let end = from + found.evidence.bytes.len();
            assert_eq!(found.evidence.bytes[offset - from], file[offset]);
            let wire = tauri::ipc::InvokeError::from(found).0;
            assert_eq!(wire["page"], page);
            assert_eq!(wire["evidence"]["continuesPreviousLine"], crosses(from));
            assert_eq!(wire["evidence"]["continuesNextLine"], crosses(end));
            assert_eq!(
                wire["evidence"],
                tauri::ipc::InvokeError::from(d.evidence(0, sample, page).unwrap()).0
            );
        }
    }
}

#[test]
fn source_line_continuations_agree_across_adjusted_page_edges() {
    let check = |left: &[u8], right: &[u8], shift: usize, continues: bool| {
        let mut file = row(0, "L", "failed").into_bytes();
        file.resize(8192 - left.len(), b'x');
        file.extend_from_slice(left);
        file.extend_from_slice(right);
        let f = Fixture::new(&file);
        let d = f.document();
        let cut = 8192 - shift;
        let first = d.evidence(0, Sample::First, 0).unwrap();
        let next = d.evidence(0, Sample::First, 1).unwrap();
        assert_eq!(first.bytes, file[..cut]);
        assert_eq!(next.start, cut.to_string());
        assert_eq!(next.bytes, file[cut..]);
        let first = tauri::ipc::InvokeError::from(first).0;
        let next = tauri::ipc::InvokeError::from(next).0;
        let split_crlf = &file[cut - 1..=cut] == b"\r\n";
        assert_eq!(first["startsWithSplitCrlf"], false);
        assert_eq!(first["endsWithSplitCrlf"], split_crlf);
        assert_eq!(next["startsWithSplitCrlf"], split_crlf);
        assert_eq!(next["endsWithSplitCrlf"], false);
        assert_eq!(first["continuesPreviousLine"], false);
        assert_eq!(
            first["continuesNextLine"], continues,
            "{left:?} | {right:?}"
        );
        assert_eq!(
            next["continuesPreviousLine"], continues,
            "{left:?} | {right:?}"
        );
        assert_eq!(next["continuesNextLine"], false);
    };
    check(b"\n", b"x", 0, false);
    check(b"\r\n", b"x", 0, false);
    check(b"\r", b"\n", 0, true);
    check(b"\r", b"x", 0, true);
    check(b"x", b"\n", 0, true);
    check(b"x", b"\r\n", 0, true);
    check(b"\r", b"\r\n", 0, true);
    check(b"\0", b"x", 0, true);
    check(b"\n\xe2\x82", b"!", 0, true);
    for scalar in ["é", "界", "🗼"] {
        let suffix = format!("\n{scalar}");
        for shift in 1..scalar.len() {
            let (left, right) = suffix.as_bytes().split_at(1 + shift);
            check(left, right, shift, false);
            check(&left[1..], right, shift, true);
        }
    }
}

#[test]
fn byte_jumps_identify_both_halves_of_split_crlf_and_a_final_lone_cr() {
    let mut file = row(0, "L", "failed").into_bytes();
    for edge in [8192, 16384] {
        file.resize(edge - 1, b'x');
        file.extend_from_slice(b"\r\n");
    }
    file.push(b'\r');
    let f = Fixture::new(&file);
    let d = f.document();
    for offset in [8191, 8192, 16383, 16384, 16385] {
        let found = d
            .source_at_byte(0, Sample::First, &offset.to_string())
            .unwrap();
        let page = offset / 8192;
        assert_eq!(found.page, page);
        let wire = tauri::ipc::InvokeError::from(found.evidence).0;
        assert_eq!(wire["startsWithSplitCrlf"], page > 0);
        assert_eq!(wire["endsWithSplitCrlf"], page < 2);
        assert_eq!(
            wire,
            tauri::ipc::InvokeError::from(d.evidence(0, Sample::First, page).unwrap()).0
        );
    }
}

#[test]
fn evidence_end_page_includes_complete_utf8_scalar_at_eof() {
    let mut file = row(0, "L", "failed").into_bytes();
    file.resize(8191, b'a');
    file.extend_from_slice("界".as_bytes());
    let f = Fixture::new(&file);
    let tail = f.document().evidence(0, Sample::First, 1).unwrap();
    assert_eq!(tail.sample_end_page, 1);
    assert_eq!(tail.invalid_utf8, None);
    assert_eq!(tail.start, "8191");
    assert_eq!(tail.sample_start, "0");
    assert_eq!(tail.sample_end, file.len().to_string());
    assert_eq!(
        &tail.bytes[tail.selected_start..tail.selected_end],
        "界".as_bytes()
    );
    assert!(!tail.next);
}

#[test]
fn evidence_accepts_encoded_replacement_characters_and_nuls() {
    let log = row(0, "L", "valid \u{fffd}\0界");
    let f = Fixture::new(log.as_bytes());
    let page = f.document().evidence(0, Sample::First, 0).unwrap();
    assert_eq!(page.bytes, log.as_bytes());
    let reply = tauri::ipc::InvokeError::from(page).0;
    assert!(reply.get("invalidUtf8").unwrap().is_null());
    assert!(reply.get("invalidUtf8Starts").is_none());
}

#[test]
fn invalid_starts_are_relative_to_the_adjusted_evidence_page() {
    let mut file = row(0, "L", "valid").into_bytes();
    file.push(0xff);
    file.resize(8191, b'a');
    file.extend_from_slice("界".as_bytes());
    file.extend_from_slice(b"\x80\xff");
    file.extend_from_slice("\u{2066}".as_bytes());
    file.extend_from_slice(b"\xf0\x9f");
    let fixture = Fixture::new(&file);
    let doc = fixture.document();
    let first = tauri::ipc::InvokeError::from(doc.evidence(0, Sample::First, 0).unwrap()).0;
    assert_eq!(first["invalidUtf8"], row(0, "L", "valid").len());
    assert!(first.get("invalidUtf8Starts").is_none());
    let next = doc.source_at_byte(0, Sample::First, "8195").unwrap();
    let reply = tauri::ipc::InvokeError::from(next.evidence).0;
    assert_eq!(reply["start"], "8191");
    assert_eq!(reply["invalidUtf8"], 3);
    assert_eq!(reply["directionControl"]["index"], 5);
    assert_eq!(reply["invalidUtf8Starts"][0], 0b1_0001_1000);
    assert_eq!(reply["invalidUtf8Starts"].as_array().unwrap().len(), 1);
}

#[test]
fn evidence_reports_invalid_utf8_in_context_before_and_after_the_sample() {
    let mut file = b"\x80prefix\n".to_vec();
    let selected = row(0, "L", "valid");
    let following = row(1, "M", "next");
    file.extend_from_slice(selected.as_bytes());
    file.extend_from_slice(following.as_bytes());
    file.extend_from_slice(b"\xf0\x9f\x99");
    let f = Fixture::new(&file);
    let d = f.document();
    let before = d.evidence(0, Sample::First, -1).unwrap();
    assert_eq!(before.selected_start, before.bytes.len());
    assert_eq!(tauri::ipc::InvokeError::from(before).0["invalidUtf8"], 0);
    let page = d.evidence(0, Sample::First, 0).unwrap();
    assert_eq!(page.selected_end, selected.len());
    let offset = selected.len() + following.len();
    assert_eq!(page.invalid_utf8, Some(offset));
    assert_eq!(&page.bytes[offset..], b"\xf0\x9f\x99");
}

const BIDI_CONTROLS: [u32; 12] = [
    0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
];

#[test]
fn evidence_reports_the_first_direction_control_by_utf8_byte_index() {
    let prefix = row(0, "L", "多字节");
    for code in BIDI_CONTROLS {
        let log = format!("{prefix}{}\u{200e}", char::from_u32(code).unwrap());
        let f = Fixture::new(log.as_bytes());
        let page = f.document().evidence(0, Sample::First, 0).unwrap();
        assert_eq!(page.bytes, log.as_bytes());
        assert_eq!(page.invalid_utf8, None);
        let wire = tauri::ipc::InvokeError::from(page).0;
        assert_eq!(
            wire["directionControl"]["index"],
            prefix.len(),
            "U+{code:04X}"
        );
        assert_eq!(wire["directionControl"]["codePoint"], code);
        let second = prefix.len() + char::from_u32(code).unwrap().len_utf8();
        let words = wire["directionControl"]["starts"].as_array().unwrap();
        let indices: Vec<_> = (0..log.len())
            .filter(|i| words[i / 32].as_u64().unwrap() & (1 << (i % 32)) != 0)
            .collect();
        assert_eq!(indices, [prefix.len(), second]);
    }
}

#[test]
fn evidence_ignores_rtl_text_nearby_marks_and_malformed_lookalikes() {
    let mut log = row(0, "L", "שלום عربي \\u202e").into_bytes();
    log.extend_from_slice(
        "\u{61b}\u{61d}\u{200d}\u{2010}\u{2029}\u{202f}\u{2065}\u{206a}".as_bytes(),
    );
    let invalid = log.len();
    log.extend_from_slice(b"\xe2\x80\xff\xae\xd8\x00\x9c\xe2\x81");
    let f = Fixture::new(&log);
    let page = f.document().evidence(0, Sample::First, 0).unwrap();
    assert_eq!(page.invalid_utf8, Some(invalid));
    let wire = tauri::ipc::InvokeError::from(page).0;
    assert!(wire.get("directionControl").unwrap().is_null());
}

#[test]
fn direction_controls_in_context_keep_original_indices_around_invalid_bytes() {
    let mut log = "\u{061c}".as_bytes().to_vec();
    log.extend_from_slice(b"\xff\n");
    let anchor = log.len();
    let selected = row(0, "L", "valid");
    log.extend_from_slice(selected.as_bytes());
    log.extend_from_slice(row(1, "M", "next").as_bytes());
    let invalid = log.len() - anchor;
    log.extend_from_slice(b"\xff\xe2\x82");
    let index = log.len() - anchor;
    log.extend_from_slice("\u{2069}".as_bytes());
    let f = Fixture::new(&log);
    let d = f.document();
    let before = d.evidence(0, Sample::First, -1).unwrap();
    assert_eq!(before.selected_start, before.bytes.len());
    assert_eq!(before.direction_control.unwrap().index, 0);
    assert_eq!(before.invalid_utf8, Some("\u{061c}".len()));
    let page = d.evidence(0, Sample::First, 0).unwrap();
    assert_eq!(page.selected_end, selected.len());
    assert_eq!(page.invalid_utf8, Some(invalid));
    let control = page.direction_control.unwrap();
    assert_eq!(control.index, index);
    assert_eq!(control.code_point, 0x2069);
}

#[test]
fn direction_control_crossing_a_nominal_edge_belongs_only_to_the_adjusted_page() {
    let mut log = row(0, "L", "failed").into_bytes();
    log.resize(8190, b'a');
    log.extend_from_slice("\u{202e}".as_bytes());
    let f = Fixture::new(&log);
    let d = f.document();
    let first = d.evidence(0, Sample::First, 0).unwrap();
    assert_eq!(first.bytes, &log[..8190]);
    assert!(first.direction_control.is_none());
    let found = d.source_at_byte(0, Sample::First, "8191").unwrap();
    assert_eq!(found.page, 1);
    assert_eq!(found.evidence.start, "8190");
    assert_eq!(found.evidence.bytes, &log[8190..]);
    assert_eq!(found.evidence.invalid_utf8, None);
    let control = found.evidence.direction_control.unwrap();
    assert_eq!(control.index, 0);
    assert_eq!(control.code_point, 0x202e);
    assert!(
        tauri::ipc::InvokeError::from(control)
            .0
            .get("starts")
            .is_none()
    );
}

#[test]
fn direction_starts_span_invalid_chunks_and_word_edges_on_an_adjusted_page() {
    let mut log = row(0, "L", "failed").into_bytes();
    log.resize(8190, b'a');
    log.extend_from_slice("\u{202e}".as_bytes());
    log.extend_from_slice(b"\xff\xe2\x80\xff");
    log.resize(8190 + 31, b'a');
    log.extend_from_slice("\u{061c}\u{2069}".as_bytes());
    log.extend_from_slice(b"\xe2\x81");
    let f = Fixture::new(&log);
    let d = f.document();
    let next = d.source_at_byte(0, Sample::First, "8222").unwrap();
    assert_eq!(next.page, 1);
    let wire = tauri::ipc::InvokeError::from(next.evidence).0;
    assert_eq!(wire["start"], "8190");
    assert_eq!(wire["directionControl"]["index"], 0);
    assert_eq!(wire["directionControl"]["codePoint"], 0x202e);
    assert_eq!(wire["directionControl"]["starts"][0], 0x8000_0001u32);
    assert_eq!(wire["directionControl"]["starts"][1], 2);
    assert_eq!(wire["invalidUtf8Starts"][0], 0b101_1000);
    assert_eq!(wire["invalidUtf8Starts"][1], 16);
}

#[test]
fn evidence_pages_are_byte_exact_across_unicode_binary_and_long_events() {
    let prefix = b"unheaded\n";
    let mut file = prefix.to_vec();
    let mut event = row(0, "L", "failed").into_bytes();
    event.resize(8191, b'a');
    event.extend_from_slice("界".as_bytes());
    event.extend_from_slice(b"\xe2(\xa1\xff\0\r\n");
    event.resize(18000, b'q');
    event.push(b'\n');
    file.extend_from_slice(&event);
    file.extend_from_slice(row(2, "M", "next").as_bytes());
    let f = Fixture::new(&file);
    let d = f.document();
    let before = d.evidence(0, Sample::First, -1).unwrap();
    assert_eq!(&before.bytes, prefix);
    assert_eq!(before.sample_end_page, 2);
    let mut seen = Vec::new();
    for page in 0..3 {
        let part = d.evidence(0, Sample::First, page).unwrap();
        assert_eq!(part.sample_start, prefix.len().to_string());
        assert_eq!(part.sample_end, (prefix.len() + event.len()).to_string());
        assert_eq!(part.invalid_utf8, (page == 1).then_some("界".len()));
        assert_eq!(part.sample_end_page, 2);
        assert!(part.bytes.len() <= 8195);
        if page == 0 {
            assert_eq!(part.bytes.len(), 8191);
        }
        if page == 1 {
            assert!(part.bytes.starts_with("界".as_bytes()));
        }
        seen.extend_from_slice(&part.bytes[part.selected_start..part.selected_end]);
        assert_eq!(part.next, page < 2);
        assert!(part.previous);
    }
    assert_eq!(seen, event);
    assert!(d.evidence(0, Sample::First, i64::MAX).is_err());
}
#[test]
fn open_registration_retry_preserves_the_ready_snapshot_and_publication_order() {
    let f = Fixture::new(row(0, "L", "ready").as_bytes());
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    sessions.start("ui:1").unwrap();
    let first = sessions.finish(Ok(Some(f.document()))).unwrap().unwrap();
    let ready = sessions.current(&first.id).unwrap();
    sessions.begin("ui:2").unwrap();
    sessions.begin("ui:4").unwrap();
    assert!(sessions.start("ui:2").is_err());
    let active = sessions.start("ui:4").unwrap();
    assert!(sessions.begin("ui:5").is_err());
    sessions.cancel("ui:2").unwrap();
    assert!(!active.cancelled());
    assert!(sessions.finish(Err("failed".into())).is_err());
    assert!(std::sync::Arc::ptr_eq(
        &sessions.current(&first.id).unwrap(),
        &ready
    ));
    sessions.begin("ui:6").unwrap();
    sessions.start("ui:6").unwrap();
    let second = sessions.finish(Ok(Some(f.document()))).unwrap().unwrap();
    assert_eq!((first.id.as_str(), second.id.as_str()), ("1", "2"));
    assert!(sessions.current(&first.id).is_err());
}

#[test]
fn recovery_before_finish_stops_publication_but_keeps_the_worker_busy() {
    let file = Fixture::new(row(0, "L", "ready").as_bytes());
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    sessions.start("ui:1").unwrap();
    let first = sessions.finish(Ok(Some(file.document()))).unwrap().unwrap();
    let ready = sessions.current(&first.id).unwrap();
    sessions.begin("ui:2").unwrap();
    let job = sessions.start("ui:2").unwrap();
    let candidate = Document::open(&file.0, Profile::SpringClassic, &job).unwrap();
    assert!(sessions.recover("ui:1", None).is_err());
    for wrong in [None, Some("01"), Some("2")] {
        assert!(sessions.recover("ui:2", wrong).is_err());
    }
    assert!(!job.cancelled());
    assert!(sessions.recover("ui:2", Some(&first.id)).unwrap().is_none());
    assert!(job.cancelled());
    assert!(sessions.progress("ui:2", true).unwrap().is_none());
    assert!(sessions.begin("ui:3").is_err());
    assert!(sessions.finish(Ok(Some(candidate))).unwrap().is_none());
    assert!(std::sync::Arc::ptr_eq(
        &sessions.current(&first.id).unwrap(),
        &ready
    ));
    sessions.begin("ui:3").unwrap();
}

#[test]
fn recovery_returns_a_fresh_summary_or_only_a_close_id_for_the_current_publication() {
    let file = Fixture::new(row(1, "L", "published").as_bytes());
    let mut writer = OpenOptions::new().append(true).open(&file.0).unwrap();
    let sessions = Sessions::default();
    let rejection = |request: &str, previous: Option<&str>| {
        tauri::ipc::InvokeError::from(sessions.recover(request, previous).err().unwrap()).0
    };
    for (request, previous, id) in [("ui:4", None, "1"), ("ui:7", Some("1"), "2")] {
        sessions.begin(request).unwrap();
        sessions.start(request).unwrap();
        let summary = sessions.finish(Ok(Some(file.document()))).unwrap().unwrap();
        assert_eq!(summary.id, id);
        let ready = sessions.current(id).unwrap();
        sessions.cancel(request).unwrap();
        let recovered = sessions.recover(request, previous).unwrap().unwrap();
        assert_eq!(
            tauri::ipc::InvokeError::from(recovered).0,
            tauri::ipc::InvokeError::from(summary).0
        );
        assert!(std::sync::Arc::ptr_eq(
            &sessions.current(id).unwrap(),
            &ready
        ));
        writer.write_all(b"growth").unwrap();
        for wrong in ["ui:3", "ui:04", "ui:8", "other:7"] {
            let error = rejection(wrong, previous);
            assert_eq!(error.as_object().unwrap().len(), 2);
            assert_eq!(error["kind"], "other");
            assert!(error["message"].is_string());
        }
        let error = rejection(request, previous);
        assert_eq!(error.as_object().unwrap().len(), 3);
        assert_eq!(error["kind"], "fileChanged");
        assert_eq!(error["message"], "日志文件已变化，请重新打开。");
        assert_eq!(error["closeId"], id);
        assert_eq!(rejection(request, previous), error);
        check_file_change(
            sessions.current(id).unwrap().fresh().unwrap_err(),
            "日志文件已变化，请重新打开。",
        );
    }
    assert_eq!(
        rejection("ui:4", None),
        tauri::ipc::InvokeError::from(CommandError::Other("打开请求已失效")).0
    );
    assert!(sessions.close("1").is_err());
    sessions.close("2").unwrap();
    let expired = tauri::ipc::InvokeError::from(CommandError::EXPIRED).0;
    assert_eq!(rejection("ui:7", Some("1")), expired);
    assert_eq!(rejection("ui:7", None), expired);
}

#[test]
fn recovery_of_a_failed_replacement_never_exposes_the_stale_predecessor() {
    let file = Fixture::new(b"private");
    let mut writer = OpenOptions::new().append(true).open(&file.0).unwrap();
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    sessions.start("ui:1").unwrap();
    let first = sessions.finish(Ok(Some(file.document()))).unwrap().unwrap();
    writer.write_all(b"growth").unwrap();
    sessions.begin("ui:2").unwrap();
    sessions.start("ui:2").unwrap();
    assert!(sessions.finish(Err("failed".into())).is_err());
    let retired = sessions.recover("ui:1", None).err().unwrap();
    let mismatch = sessions.recover("ui:2", Some("2")).err().unwrap();
    assert_eq!(
        tauri::ipc::InvokeError::from(retired).0,
        tauri::ipc::InvokeError::from(CommandError::Other("打开请求已失效")).0
    );
    assert_eq!(
        tauri::ipc::InvokeError::from(mismatch).0,
        tauri::ipc::InvokeError::from(CommandError::EXPIRED).0
    );
    assert!(sessions.recover("ui:2", Some(&first.id)).unwrap().is_none());
    sessions.close(&first.id).unwrap();
}

#[test]
fn cancel_failure_replacement_and_stale_handles_do_not_mix_sessions() {
    let f = Fixture::new(row(0, "L", "oops").as_bytes());
    let writer = OpenOptions::new().append(true).open(&f.0).unwrap();
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    let a = sessions.finish(Ok(Some(f.document()))).unwrap().unwrap();
    sessions.begin("ui:2").unwrap();
    let stop = sessions.start("ui:2").unwrap();
    assert!(sessions.begin("ui:3").is_err());
    sessions.cancel("ui:1").unwrap();
    assert!(!stop.cancelled());
    sessions.cancel("ui:2").unwrap();
    assert!(sessions.finish(Err("cancelled".into())).unwrap().is_none());
    assert!(sessions.recover("ui:2", Some(&a.id)).unwrap().is_none());
    sessions.begin("ui:4").unwrap();
    assert!(sessions.finish(Err("failed".into())).is_err());
    assert!(sessions.recover("ui:4", Some(&a.id)).unwrap().is_none());
    assert!(sessions.current(&a.id).is_ok());
    sessions.begin("ui:5").unwrap();
    let b = sessions.finish(Ok(Some(f.document()))).unwrap().unwrap();
    check_error(
        sessions.current(&a.id).err().unwrap(),
        "sessionExpired",
        "重新打开",
    );
    check_error(
        sessions.close(&a.id).unwrap_err(),
        "sessionExpired",
        "重新打开",
    );
    let mut writer = writer;
    writer.write_all(b"growth").unwrap();
    check_error(
        sessions.current(&b.id).unwrap().fresh().unwrap_err(),
        "fileChanged",
        "重新打开",
    );
    sessions.close(&b.id).unwrap();
    check_error(
        sessions.current(&b.id).err().unwrap(),
        "sessionExpired",
        "重新打开",
    );
}
#[test]
fn cancellation_before_worker_start_and_stale_publication_preserve_ready_file() {
    let ready = Fixture::new(row(0, "L", "ready").as_bytes());
    let sessions = Sessions::default();
    sessions.begin("ui:1").unwrap();
    let id = sessions
        .finish(Ok(Some(ready.document())))
        .unwrap()
        .unwrap()
        .id;
    let original = sessions.current(&id).unwrap();
    sessions.begin("ui:2").unwrap();
    sessions.cancel("ui:2").unwrap();
    assert!(sessions.start("ui:2").unwrap().cancelled());
    assert!(sessions.start("ui:2").is_err());
    assert!(sessions.finish(Ok(None)).unwrap().is_none());
    let changed = Fixture::new(row(0, "M", "changed").as_bytes());
    let mut writer = OpenOptions::new().append(true).open(&changed.0).unwrap();
    sessions.begin("ui:3").unwrap();
    let job = sessions.start("ui:3").unwrap();
    let candidate = Document::open(&changed.0, Profile::SpringClassic, &job).unwrap();
    writer.write_all(b"extra").unwrap();
    check_file_change(
        sessions.finish(Ok(Some(candidate))).err().unwrap(),
        "本次选择的日志已变化，请重新打开。",
    );
    assert!(sessions.recover("ui:3", Some(&id)).unwrap().is_none());
    sessions.begin("ui:4").unwrap();
    sessions.start("ui:4").unwrap();
    sessions.cancel("ui:4").unwrap();
    assert!(
        sessions
            .finish(Err(StaleReason::Missing.into()))
            .unwrap()
            .is_none()
    );
    assert!(std::sync::Arc::ptr_eq(
        &sessions.current(&id).unwrap(),
        &original
    ));
    assert!(sessions.current(&id).unwrap().fresh().is_ok());
    sessions.close(&id).unwrap();
}

#[test]
fn group_previews_preserve_the_primary_chain_and_partial_recognition() {
    let chain = concat!(
        "failed\nPrimary\nCaused by: Middle\nCaused by: Deep: detail\n",
        "\tSuppressed: Hidden\n\tCaused by: Nested\n\nOther\nCaused by: Ignored",
    );
    let log = [
        row(0, "L", "failed"),
        row(0, "L", "failed\nPrimary: detail"),
        row(0, "L", chain),
        row(0, "L", "failed\nPrimary\nCaused by: Different"),
        row(
            0,
            "L",
            "failed\nPrimary\nCaused by: Deep\nCaused by: Bad class",
        ),
        row(0, "L", "failed\n\tat isolated"),
        row(1, "L", "failed\nPrimary\nCaused by: Deep"),
    ]
    .concat();
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let global = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let rows = &global["rows"];
    assert_eq!(global["total"], 6);
    assert!(rows[0].get("exception").unwrap().is_null());
    for (index, primary, cause, partial) in [
        (1, Some("Primary"), None, false),
        (2, Some("Primary"), Some("Deep"), false),
        (3, Some("Primary"), Some("Different"), false),
        (4, Some("Primary"), Some("Deep"), true),
        (5, None, None, true),
    ] {
        let exception = &rows[index]["exception"];
        for (key, name) in [("primary", primary), ("cause", cause)] {
            let class = exception.get(key).unwrap();
            if let Some(name) = name {
                assert_eq!(class["name"], name);
                assert_eq!(class["page"], 0);
                assert!(class.get("endPage").is_none());
                assert!(class.get("truncatedStart").is_none());
            } else {
                assert!(class.is_null());
            }
        }
        assert_eq!(exception["partial"], partial);
    }
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    let row = &scoped["rows"][0];
    assert_eq!(row["index"], 2);
    assert_eq!(row["exception"], rows[2]["exception"]);
    assert_eq!(row["messageRange"], rows[2]["messageRange"]);
    assert_eq!(
        row["messageRange"]["start"],
        log.find(chain).unwrap().to_string()
    );
    assert_eq!(row["count"], "1");
    assert_eq!(row["global"], "2");
    assert_class_spans(&d, 2, Sample::Last, 0, &[]);
    assert_class_spans(&d, 5, Sample::First, 0, &[]);
}

fn assert_class_spans(
    d: &Document,
    index: usize,
    sample: Sample,
    page: i64,
    expected: &[(&str, usize, usize)],
) {
    let evidence = tauri::ipc::InvokeError::from(d.evidence(index, sample, page).unwrap()).0;
    let spans = evidence["classSpans"].as_array().unwrap();
    assert_eq!(spans.len(), expected.len());
    for (span, &(kind, start, end)) in spans.iter().zip(expected) {
        assert_eq!(span["kind"], kind);
        assert_eq!(span["start"], start);
        assert_eq!(span["end"], end);
    }
}

#[test]
fn class_previews_mark_truncation_only_beyond_192_bytes() {
    let class = "A".repeat(192);
    let log = row(0, "L", &format!("failed\n{class}\nCaused by: {class}B"));
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let exception = &page["rows"][0]["exception"];
    assert_eq!(exception["primary"]["name"], class);
    assert!(exception["primary"].get("endPage").is_none());
    assert!(exception["primary"].get("truncatedStart").is_none());
    assert_eq!(exception["cause"]["name"], format!("{class}…"));
    assert_eq!(exception["cause"]["endPage"], 0);
    let primary = row(0, "L", "failed").len();
    let cause = primary + class.len() + "\nCaused by: ".len();
    assert_eq!(exception["cause"]["truncatedStart"], cause.to_string());
    assert_class_spans(
        &d,
        0,
        Sample::First,
        0,
        &[
            ("primary", primary, primary + class.len()),
            ("cause", cause, cause + class.len() + 1),
        ],
    );
    assert_class_spans(&d, 0, Sample::Last, 0, &[]);
}

#[test]
fn truncated_class_origins_distinguish_equal_previews_in_a_later_minute() {
    let prefix = "A".repeat(192);
    let event = |minute, suffix| {
        row(
            minute,
            "L",
            &format!("失败\n{prefix}{suffix}\nCaused by: Middle\nCaused by: {prefix}C"),
        )
    };
    let log =
        "prefix\n".to_owned() + &event(0, 'X') + &event(0, 'Y') + &event(1, 'Y') + &event(1, 'X');
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let global = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    assert_eq!(scoped["total"], 2);
    for (index, suffix) in ['X', 'Y'].into_iter().enumerate() {
        let exception = &scoped["rows"][index]["exception"];
        assert_eq!(*exception, global["rows"][index]["exception"]);
        let primary = log.find(&format!("{prefix}{suffix}")).unwrap();
        let cause = primary + log[primary..].find(&format!("{prefix}C")).unwrap();
        for (role, start) in [("primary", primary), ("cause", cause)] {
            assert_eq!(exception[role]["name"], format!("{prefix}…"));
            assert_eq!(exception[role]["truncatedStart"], start.to_string());
        }
    }
}

#[test]
fn class_links_use_first_sample_pages_and_clip_spans_to_adjusted_byte_boundaries() {
    let mut file = b"Deep\n".to_vec();
    let anchor = file.len();
    file.extend_from_slice(row(0, "L", "Primary Deep").trim_end().as_bytes());
    file.resize(anchor + 8191, b'x');
    file.extend_from_slice(b"\nPrimary: Deep\n\tat Deep");
    file.resize(anchor + 2 * 8192 - 1, b'x');
    file.extend_from_slice("界".as_bytes());
    file.push(0xff);
    file.resize(anchor + 3 * 8192 - 2 - b"\nCaused by: ".len(), b'x');
    file.extend_from_slice(b"\nCaused by: Deep\nCaused by: Bad class\n");
    let f = Fixture::new(&file);
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let exception = &page["rows"][0]["exception"];
    assert_eq!(exception["partial"], true);
    assert_eq!(exception["primary"]["page"], 1);
    assert!(exception["primary"].get("endPage").is_none());
    assert_eq!(exception["cause"]["page"], 2);
    assert_eq!(exception["cause"]["endPage"], 3);
    assert!(exception["cause"].get("truncatedStart").is_none());
    assert_class_spans(&d, 0, Sample::First, -1, &[]);
    assert_class_spans(&d, 0, Sample::First, 0, &[]);
    assert_class_spans(&d, 0, Sample::First, 1, &[("primary", 0, 7)]);
    // The UTF-8 scalar moves page 2's start back one byte. The cause straddles pages 2 and 3.
    assert_class_spans(&d, 0, Sample::First, 2, &[("cause", 8191, 8193)]);
    assert_class_spans(&d, 0, Sample::First, 3, &[("cause", 0, 2)]);
}

#[test]
fn class_end_at_a_page_boundary_uses_the_global_first_samples_last_class_byte() {
    let first = row(0, "L", "失败 traceId=a");
    let last = row(1, "L", "失败 traceId=ab");
    let class = "A".repeat(2 * 8192 - first.len());
    let log = format!("prefix\n{first}{class}\n{last}{class}\n");
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    let group = &scoped["rows"][0];
    assert_eq!(group["global"], "2");
    let primary = &group["exception"]["primary"];
    assert_eq!(primary["page"], 0);
    assert_eq!(primary["endPage"], 1);
    assert_eq!(
        primary["truncatedStart"],
        log.find(&class).unwrap().to_string()
    );
    assert_class_spans(&d, 0, Sample::First, 1, &[("primary", 0, 8192)]);
    assert_class_spans(&d, 0, Sample::First, 2, &[]);
    assert_class_spans(&d, 0, Sample::Last, 2, &[]);
}

#[test]
fn logger_ranges_distinguish_shared_previews_and_follow_the_global_first_event() {
    let prefix = "a".repeat(95);
    let first = format!("{prefix}界A");
    let second = format!("{prefix}界B");
    let literal = format!("{}…", "a".repeat(93));
    let line = |minute, logger: &str| {
        format!("1970-01-01 00:{minute:02}:00,000 [main] ERROR {logger} - failed\r\n")
    };
    let log = line(0, &first) + &line(0, &second) + &line(0, &literal) + &line(1, &first);
    let f = Fixture::new(log.as_bytes());
    let d = Document::open(&f.0, Profile::Logback, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    assert_eq!(page["total"], 3);
    let rows = &page["rows"];
    for (index, logger) in [&first, &second, &literal].into_iter().enumerate() {
        let start = log.find(logger).unwrap();
        let range = &rows[index]["loggerRange"];
        assert!(rows[index].get("loggerInvalidByte").is_none());
        assert_eq!(range["start"], start.to_string());
        assert_eq!(range["end"], (start + logger.len()).to_string());
        assert_eq!(range["truncated"], index != 2);
    }
    assert_eq!(rows[0]["logger"], format!("{prefix}…"));
    assert_eq!(rows[1]["logger"], rows[0]["logger"]);
    assert_eq!(rows[2]["logger"], literal);
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    let row = &scoped["rows"][0];
    assert_eq!(row["count"], "1");
    assert_eq!(row["global"], "2");
    assert_eq!(row["loggerRange"], rows[0]["loggerRange"]);
    let last = tauri::ipc::InvokeError::from(d.evidence(0, Sample::Last, 0).unwrap()).0;
    assert!(last.get("loggerSpan").unwrap().is_null());
}

#[test]
fn preview_directions_identify_only_real_controls_in_log4j2_fields() {
    let header = "1970-01-01 00:00:00.000 [main] ERROR ";
    let mut file = format!("{header}שלום\u{200c} - عربي U+202E \\u202e\t[U+200B] 👩‍💻").into_bytes();
    file.extend_from_slice(b"\xe2\x80\xff\xae\n");
    let mut offsets = Vec::new();
    for code in BIDI_CONTROLS {
        let ch = char::from_u32(code).unwrap();
        let logger = file.len() + header.len();
        file.extend_from_slice(format!("{header}{ch} - 🙂{ch}\u{2069}\n").as_bytes());
        offsets.push((logger, logger + ch.len_utf8() + " - 🙂".len()));
    }
    let f = Fixture::new(&file);
    let d = Document::open(&f.0, Profile::Log4j2, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let rows = &page["rows"];
    assert_eq!(page["total"], 13);
    assert!(rows[0].get("loggerDirection").is_none());
    assert!(rows[0].get("messageDirection").is_none());
    for group in rows.as_array().unwrap() {
        assert!(group.get("loggerSpecial").is_none());
        assert!(group.get("messageSpecial").is_none());
    }
    for (i, (logger, message)) in offsets.into_iter().enumerate() {
        let group = &rows[i + 1];
        for (field, offset) in [("loggerDirection", logger), ("messageDirection", message)] {
            assert_eq!(group[field]["offset"], offset.to_string());
            assert_eq!(group[field]["codePoint"], BIDI_CONTROLS[i]);
            assert_eq!(group[field].as_object().unwrap().len(), 2);
        }
    }
}

#[test]
fn preview_specials_locate_nul_and_a_log4j2_message_across_a_page_cut() {
    let header = "1970-01-01 00:00:00.000 [";
    let fields = "] ERROR a\0\x1b - 🙂";
    let thread = "t".repeat(8191 - header.len() - fields.len());
    let log = format!("{header}{thread}{fields}\u{feff}\u{2060}\n");
    let f = Fixture::new(log.as_bytes());
    let d = Document::open(&f.0, Profile::Log4j2, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let row = &page["rows"][0];
    assert_eq!(
        row["loggerSpecial"]["offset"],
        log.find('\0').unwrap().to_string()
    );
    assert_eq!(row["loggerSpecial"]["codePoint"], 0);
    let special = &row["messageSpecial"];
    assert_eq!(special["offset"], "8191");
    assert_eq!(special["codePoint"], 0xfeff);
    assert_eq!(special.as_object().unwrap().len(), 2);
    let found = d.source_at_byte(0, Sample::First, "8191").unwrap();
    assert_eq!(found.page, 1);
    assert_eq!(found.evidence.bytes, log.as_bytes()[8191..]);
}

#[test]
fn preview_controls_keep_first_sample_offsets_after_invalid_bytes_and_page_splits() {
    let header = "1970-01-01 00:00:00,000 [] ERROR ";
    let thread = "t".repeat(8191 - header.len() - 2);
    let mut file = Vec::new();
    for minute in [0, 1] {
        file.extend_from_slice(
            format!("1970-01-01 00:0{minute}:00,000 [{thread}] ERROR ").as_bytes(),
        );
        file.extend_from_slice(b"\xe2\x82");
        file.extend_from_slice("\u{202e}\u{200f}\u{200b}\0 - ".as_bytes());
        file.extend_from_slice(b"\xff!");
        file.extend_from_slice("界\u{ad}\u{061c}\u{2069}\n".as_bytes());
    }
    let f = Fixture::new(&file);
    let d = Document::open(&f.0, Profile::Logback, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    let group = &page["rows"][0];
    let message = 8191 + "\u{202e}\u{200f}\u{200b}\0 - ".len();
    assert_eq!(group["global"], "2");
    assert_eq!(group["loggerInvalidByte"], "8189");
    assert_eq!(group["messageInvalidByte"], message.to_string());
    assert_eq!(group["loggerDirection"]["offset"], "8191");
    assert_eq!(group["loggerDirection"]["codePoint"], 0x202e);
    assert_eq!(
        group["messageDirection"]["offset"],
        (message + 2 + "界\u{ad}".len()).to_string()
    );
    assert_eq!(group["messageDirection"]["codePoint"], 0x061c);
    assert_eq!(group["loggerSpecial"]["offset"], "8197");
    assert_eq!(group["loggerSpecial"]["codePoint"], 0x200b);
    assert_eq!(
        group["messageSpecial"]["offset"],
        (message + 2 + "界".len()).to_string()
    );
    assert_eq!(group["messageSpecial"]["codePoint"], 0xad);
    let found = d.source_at_byte(0, Sample::First, "8191").unwrap();
    assert_eq!(found.page, 1);
    assert_eq!(found.evidence.direction_control.unwrap().index, 0);
    assert_eq!(found.evidence.bytes, file[8191..16384]);
}

#[test]
fn preview_separators_locate_the_first_sample_in_both_scopes() {
    let line = |minute, message: &str| {
        format!("1970-01-01 00:0{minute}:00,000 [main] ERROR A\u{3000}B - {message}\n")
    };
    let message = "a\u{a0}b\u{202f}c\u{a0}";
    let log = line(0, message) + &line(1, "a b c ") + &line(1, "a〔U+00A0〕b") + &line(1, message);
    let f = Fixture::new(log.as_bytes());
    let d = Document::open(&f.0, Profile::Logback, &OpenJob::default()).unwrap();
    for scope in [None, Some(60)] {
        let page = tauri::ipc::InvokeError::from(d.groups(scope, 0).unwrap()).0;
        let rows = page["rows"].as_array().unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0]["global"], "2");
        assert_eq!(rows[0]["message"], message);
        for (field, ch) in [("loggerSpecial", '\u{3000}'), ("messageSpecial", '\u{a0}')] {
            assert_eq!(rows[0][field]["offset"], log.find(ch).unwrap().to_string());
            assert_eq!(rows[0][field]["codePoint"], u32::from(ch));
        }
        assert!(
            rows[1..]
                .iter()
                .all(|row| row.get("messageSpecial").is_none())
        );
    }
}

#[test]
fn preview_operators_keep_first_sample_bytes_and_separate_direction_controls() {
    let fields = "A\u{2066}\u{2061}\u{2062}B - 👩‍💻\u{2063}\u{2064}\u{2069}";
    let line = |minute| format!("1970-01-01 00:0{minute}:00,000 [main] ERROR {fields}\n");
    let log = line(0) + &line(1);
    let f = Fixture::new(log.as_bytes());
    let d = Document::open(&f.0, Profile::Logback, &OpenJob::default()).unwrap();
    for scope in [None, Some(60)] {
        let page = tauri::ipc::InvokeError::from(d.groups(scope, 0).unwrap()).0;
        let group = &page["rows"][0];
        assert_eq!(group["global"], "2");
        for (field, ch) in [
            ("loggerDirection", '\u{2066}'),
            ("loggerSpecial", '\u{2061}'),
            ("messageSpecial", '\u{2063}'),
            ("messageDirection", '\u{2069}'),
        ] {
            assert_eq!(group[field]["offset"], log.find(ch).unwrap().to_string());
            assert_eq!(group[field]["codePoint"], u32::from(ch));
        }
    }
    let evidence = d.evidence(0, Sample::First, 0).unwrap();
    assert_eq!(evidence.bytes, log.as_bytes());
}

#[test]
fn preview_controls_respect_both_utf8_aligned_caps() {
    check_preview_caps(
        ("loggerDirection", '\u{202e}'),
        ("messageDirection", '\u{200e}'),
    );
    check_preview_caps(
        ("loggerSpecial", '\u{2060}'),
        ("messageSpecial", '\u{200b}'),
    );
    check_preview_caps(
        ("loggerSpecial", '\u{1680}'),
        ("messageSpecial", '\u{2028}'),
    );
    check_preview_caps(
        ("loggerSpecial", '\u{2062}'),
        ("messageSpecial", '\u{2064}'),
    );
    check_preview_caps(("loggerSpecial", '\u{a0}'), ("messageSpecial", '\u{a0}'));
}

fn check_preview_caps(logger_control: (&str, char), message_control: (&str, char)) {
    let mut log = String::new();
    let width = logger_control.1.len_utf8();
    assert_eq!(width, message_control.1.len_utf8());
    for remaining in (0..=width).rev() {
        let logger = "x".repeat(96 - remaining);
        let message = "y".repeat(192 - remaining);
        log.push_str(&format!(
            "1970-01-01 00:00:00,000 [main] ERROR {logger}{}! - {message}{}!\n",
            logger_control.1, message_control.1
        ));
    }
    let f = Fixture::new(log.as_bytes());
    let d = Document::open(&f.0, Profile::Logback, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let rows = page["rows"].as_array().unwrap();
    assert_eq!(rows.len(), width + 1);
    let first = log.lines().next().unwrap();
    for (field, offset) in [
        (logger_control.0, first.find(logger_control.1)),
        (message_control.0, first.rfind(message_control.1)),
    ] {
        assert_eq!(rows[0][field]["offset"], offset.unwrap().to_string());
        assert!(rows[1..].iter().all(|group| group.get(field).is_none()));
    }
}

#[test]
fn logger_preview_distinguishes_invalid_bytes_in_the_representative_prefix() {
    let mut file = Vec::new();
    let mut add = |minute, logger: &[u8]| {
        let header = format!("1970-01-01 00:{minute:02}:00,000 [main] ERROR ");
        file.extend_from_slice(header.as_bytes());
        let start = file.len();
        file.extend_from_slice(logger);
        file.extend_from_slice(b" - fail\xff\r\n");
        start
    };
    let prefix = "界\u{202e}";
    let malformed = [prefix.as_bytes(), b"\xe2\x82!\xff"].concat();
    let literal = String::from_utf8_lossy(&malformed);
    add(0, literal.as_bytes());
    let invalid = add(0, &malformed) + prefix.len();
    let edge = add(0, &[&[b'x'; 95][..], b"\xff!"].concat()) + 95;
    add(0, &[&[b'y'; 96][..], b"\xff"].concat());
    add(1, &malformed);

    let f = Fixture::new(&file);
    let d = Document::open(&f.0, Profile::Logback, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let rows = &page["rows"];
    assert_eq!(page["total"], 4);
    assert_eq!(rows[0]["logger"], literal.as_ref());
    assert_eq!(rows[1]["logger"], rows[0]["logger"]);
    assert!(rows[0].get("loggerInvalidByte").is_none());
    assert_eq!(rows[1]["loggerInvalidByte"], invalid.to_string());
    let message_invalid = invalid + b"\xe2\x82!\xff - fail".len();
    assert_eq!(rows[1]["messageInvalidByte"], message_invalid.to_string());
    assert_eq!(rows[2]["loggerInvalidByte"], edge.to_string());
    assert_eq!(rows[2]["loggerRange"]["truncated"], true);
    assert!(rows[3].get("loggerInvalidByte").is_none());
    assert_eq!(rows[3]["loggerRange"]["truncated"], true);
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(60), 0).unwrap()).0;
    let row = &scoped["rows"][0];
    assert_eq!(row["count"], "1");
    assert_eq!(row["global"], "2");
    assert_eq!(row["loggerInvalidByte"], invalid.to_string());
    assert_eq!(row["messageInvalidByte"], message_invalid.to_string());
}

#[test]
fn logger_span_clips_to_utf8_aligned_pages_without_losing_byte_coordinates() {
    let mut file = b"preamble\n".to_vec();
    let anchor = file.len();
    let header = format!("1970-01-01 00:00:00.000 [{}] ERROR ", "t".repeat(8192));
    file.extend_from_slice(header.as_bytes());
    let start = file.len();
    file.push(0xff);
    let split = anchor + 2 * 8192 - 1;
    file.resize(split, b'x');
    file.extend_from_slice("界\u{202e}".as_bytes());
    file.push(0xff);
    let end = file.len();
    file.extend_from_slice(b" - failed\n");
    file.resize(anchor + 3 * 8192 + 1, b'a');
    let f = Fixture::new(&file);
    let d = Document::open(&f.0, Profile::Log4j2, &OpenJob::default()).unwrap();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    assert!(
        page["rows"][0]["logger"]
            .as_str()
            .unwrap()
            .starts_with('\u{fffd}')
    );
    assert!(page["rows"][0].get("messageInvalidByte").is_none());
    assert_eq!(page["rows"][0]["loggerInvalidByte"], start.to_string());
    let range = &page["rows"][0]["loggerRange"];
    assert_eq!(range["start"], start.to_string());
    assert_eq!(range["end"], end.to_string());
    for page in [-1, 0, 3] {
        let data = tauri::ipc::InvokeError::from(d.evidence(0, Sample::First, page).unwrap()).0;
        assert!(data.get("loggerSpan").unwrap().is_null());
    }
    for (at, page, from, to) in [
        (start, 1, start - anchor - 8192, 8191),
        (end - 1, 2, 0, end - split),
    ] {
        let found = d.source_at_byte(0, Sample::First, &at.to_string()).unwrap();
        assert_eq!(found.page, page);
        let data = tauri::ipc::InvokeError::from(found.evidence).0;
        assert_eq!(data["loggerSpan"]["start"], from);
        assert_eq!(data["loggerSpan"]["end"], to);
        if page == 2 {
            assert_eq!(data["directionControl"]["index"], 3);
            assert_eq!(data["invalidUtf8"], 6);
            assert_eq!(data["messageSpan"]["start"], to + 3);
        }
    }
}

#[test]
fn logger_bounds_exclude_spring_column_padding() {
    let log = row(0, "svc", "failed");
    let start = log.find("svc").unwrap();
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let range = &page["rows"][0]["loggerRange"];
    assert_eq!(range["start"], start.to_string());
    assert_eq!(range["end"], (start + 3).to_string());
    assert_eq!(range["truncated"], false);
    let data = tauri::ipc::InvokeError::from(d.evidence(0, Sample::First, 0).unwrap()).0;
    assert_eq!(data["loggerSpan"]["start"], start);
    assert_eq!(data["loggerSpan"]["end"], start + 3);
}

#[test]
fn message_preview_distinguishes_empty_and_literal_ellipsis_at_the_limit() {
    let message = format!("{}…", "a".repeat(189));
    let log = row(0, "L", "") + row(1, "L", &message).trim_end_matches('\n');
    let f = Fixture::new(log.as_bytes());
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let empty = &page["rows"][0];
    assert_eq!(empty["message"], "");
    assert!(empty.get("messageRange").unwrap().is_null());
    assert!(empty.get("messageInvalidByte").is_none());
    let evidence = tauri::ipc::InvokeError::from(d.evidence(0, Sample::First, 0).unwrap()).0;
    assert!(evidence.get("messageSpan").unwrap().is_null());
    let full = &page["rows"][1];
    assert_eq!(full["message"], message);
    assert_eq!(full["messageRange"]["truncated"], false);
    assert_eq!(full["messageRange"]["end"], log.len().to_string());
    let found = d
        .source_at_byte(1, Sample::First, &(log.len() - 1).to_string())
        .unwrap();
    let span = &tauri::ipc::InvokeError::from(found.evidence).0["messageSpan"];
    assert_eq!(span["end"], row(1, "L", &message).len() - 1);
}

#[test]
fn message_preview_attributes_only_malformed_bytes_to_the_global_first_sample() {
    let prefix = "界\u{202e}";
    let literal = format!("{prefix}\u{fffd}!\u{fffd}");
    let mut file = row(0, "L", &literal).into_bytes();
    for minute in [1, 2] {
        file.extend_from_slice(row(minute, "L", prefix).trim_end_matches('\n').as_bytes());
        file.extend_from_slice(b"\xe2\x82!\xff\r\n");
    }
    let invalid = file
        .windows(2)
        .position(|bytes| bytes == b"\xe2\x82")
        .unwrap();
    let f = Fixture::new(&file);
    let d = f.document();
    let global = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let rows = &global["rows"];
    assert_eq!(rows[0]["message"], literal);
    assert!(rows[0].get("messageInvalidByte").is_none());
    assert_eq!(rows[1]["message"], literal);
    assert_eq!(rows[1]["messageInvalidByte"], invalid.to_string());
    let scoped = tauri::ipc::InvokeError::from(d.groups(Some(120), 0).unwrap()).0;
    let group = &scoped["rows"][0];
    assert_eq!(group["count"], "1");
    assert_eq!(group["global"], "2");
    assert_eq!(group["messageInvalidByte"], invalid.to_string());
    assert_eq!(group["messageRange"], rows[1]["messageRange"]);
}

#[test]
fn message_preview_reports_invalid_bytes_only_inside_the_decoded_prefix() {
    let header = row(0, "L", "");
    let header = header.trim_end_matches('\n').as_bytes();
    let mut file = header.to_vec();
    let start = file.len();
    file.push(0xff);
    file.extend_from_slice("\u{202e}".as_bytes());
    file.resize(start + 193, b'a');
    file.push(b'\n');
    file.extend_from_slice(header);
    file.resize(file.len() + 192, b'b');
    file.extend_from_slice(b"\xff\n");
    file.extend_from_slice(header);
    file.resize(file.len() + 191, b'c');
    let edge = file.len();
    file.extend_from_slice(b"\xe2\x82!\n");
    file.extend_from_slice(header);
    let tail = file.len();
    file.extend_from_slice(b"\xe2\x82");

    let f = Fixture::new(&file);
    let page = tauri::ipc::InvokeError::from(f.document().groups(None, 0).unwrap()).0;
    let rows = &page["rows"];
    assert_eq!(rows[0]["messageInvalidByte"], start.to_string());
    assert_eq!(rows[0]["messageRange"]["truncated"], true);
    assert!(rows[1].get("messageInvalidByte").is_none());
    assert_eq!(rows[1]["messageRange"]["truncated"], true);
    assert_eq!(rows[2]["messageInvalidByte"], edge.to_string());
    assert_eq!(rows[2]["messageRange"]["truncated"], true);
    assert_eq!(rows[3]["message"], "\u{fffd}");
    assert_eq!(rows[3]["messageInvalidByte"], tail.to_string());
}

#[test]
fn message_span_clips_only_the_representative_header_across_shifted_pages() {
    let mut file = b"preamble\n".to_vec();
    let anchor = file.len();
    let header = row(0, "L", "").replace("main", &"t".repeat(8192));
    file.extend_from_slice(header.trim_end_matches('\n').as_bytes());
    let start = file.len();
    let split = anchor + 2 * 8192 - 1;
    file.resize(split, b'x');
    file.extend_from_slice("界".as_bytes());
    file.extend_from_slice(b"\xffPrimary");
    let end = file.len();
    file.extend_from_slice(b"\r\nPrimary: Primary\r\n");
    file.resize(anchor + 3 * 8192 + 4, b'a');
    let f = Fixture::new(&file);
    let d = f.document();
    let page = tauri::ipc::InvokeError::from(d.groups(None, 0).unwrap()).0;
    let range = &page["rows"][0]["messageRange"];
    assert_eq!(range["start"], start.to_string());
    assert_eq!(range["end"], end.to_string());
    assert_eq!(range["truncated"], true);
    for (sample, page) in [
        (Sample::First, -1),
        (Sample::First, 0),
        (Sample::First, 3),
        (Sample::Last, 1),
    ] {
        let data = tauri::ipc::InvokeError::from(d.evidence(0, sample, page).unwrap()).0;
        assert!(data.get("messageSpan").unwrap().is_null());
    }
    for (at, page, from, to) in [
        (start, 1, start - anchor - 8192, 8191),
        (end - 1, 2, 0, end - split),
    ] {
        let found = d.source_at_byte(0, Sample::First, &at.to_string()).unwrap();
        assert_eq!(found.page, page);
        let data = tauri::ipc::InvokeError::from(found.evidence).0;
        assert_eq!(data["messageSpan"]["start"], from);
        assert_eq!(data["messageSpan"]["end"], to);
    }
    let class = end - split + 2;
    assert_class_spans(&d, 0, Sample::First, 2, &[("primary", class, class + 7)]);
}

#[test]
fn preview_truncation_preserves_valid_utf8() {
    let message = format!("A{}", "界".repeat(64));
    let fixture = Fixture::new(row(0, "L", &message).as_bytes());
    let page = fixture.document().groups(None, 0).unwrap();
    assert_eq!(page.rows[0].message, format!("A{}…", "界".repeat(63)));
    let row = &tauri::ipc::InvokeError::from(page).0["rows"][0];
    assert_eq!(row["messageRange"]["truncated"], true);
    assert!(row.get("messageInvalidByte").is_none());
}
#[test]
fn empty_file_has_empty_first_pages() {
    let f = Fixture::new(b"");
    let d = f.document();
    assert!(d.buckets(0).unwrap().rows.is_empty());
    assert!(d.groups(None, 0).unwrap().rows.is_empty());
    let location = tauri::ipc::InvokeError::from(d.locate_minute(0).unwrap()).0;
    for key in ["exact", "previous", "next"] {
        assert!(location.get(key).unwrap().is_null());
    }
}

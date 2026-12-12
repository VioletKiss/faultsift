use crate::{
    document::{Document, Profile, Sample},
    session::{OpenJob, Progress, Sessions},
};
use std::{
    fs::{File, OpenOptions},
    io::Write,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

struct Fixture(PathBuf);
impl Fixture {
    fn new(bytes: &[u8]) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-fs040-{}-{}",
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

#[test]
fn progress_belongs_only_to_the_pending_open_and_cancellation_wins_before_finish() {
    let sessions = Sessions::default();
    let file = Fixture::new(b"data\r\n");
    sessions.begin("a").unwrap();
    let job = sessions.start("a").unwrap();
    assert_eq!(sessions.progress("a").unwrap(), None);
    let candidate = Document::open(&file.0, Profile::SpringClassic, &job).unwrap();
    assert_eq!(
        sessions.progress("a").unwrap(),
        Some(Progress {
            scanned: "6".into(),
            total: "6".into()
        })
    );
    assert_eq!(sessions.progress("b").unwrap(), None);
    sessions.cancel("a").unwrap();
    assert_eq!(sessions.progress("a").unwrap(), None);
    assert!(sessions.finish(Ok(Some(candidate))).unwrap().is_none());
    sessions.begin("b").unwrap();
    let second = sessions.start("b").unwrap();
    second.record(9007199254740993, u64::MAX);
    sessions.cancel("a").unwrap();
    assert_eq!(sessions.progress("a").unwrap(), None);
    assert_eq!(
        sessions.progress("b").unwrap(),
        Some(Progress {
            scanned: "9007199254740993".into(),
            total: "18446744073709551615".into()
        })
    );
    assert!(sessions.finish(Err("failed".into())).is_err());
    assert_eq!(sessions.progress("b").unwrap(), None);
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
    assert_eq!(d.buckets(0).unwrap().rows.len(), 16);
    assert_eq!(d.buckets(1).unwrap().rows.len(), 5);
    assert!(d.buckets(usize::MAX).is_err());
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
fn evidence_pages_are_byte_exact_across_unicode_binary_and_long_events() {
    let prefix = b"unheaded\n";
    let mut file = prefix.to_vec();
    let mut event = row(0, "L", "failed").into_bytes();
    event.resize(8191, b'a');
    event.extend_from_slice("界".as_bytes());
    event.extend_from_slice(b"\xff\0\r\n");
    event.resize(18000, b'q');
    event.push(b'\n');
    file.extend_from_slice(&event);
    file.extend_from_slice(row(2, "M", "next").as_bytes());
    let f = Fixture::new(&file);
    let d = f.document();
    let before = d.evidence(0, Sample::First, -1).unwrap();
    assert_eq!(&before.bytes, prefix);
    let mut seen = Vec::new();
    for page in 0..3 {
        let part = d.evidence(0, Sample::First, page).unwrap();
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
fn cancel_failure_replacement_and_stale_handles_do_not_mix_sessions() {
    let f = Fixture::new(row(0, "L", "oops").as_bytes());
    let writer = OpenOptions::new().append(true).open(&f.0).unwrap();
    let sessions = Sessions::default();
    sessions.begin("a").unwrap();
    let a = sessions.finish(Ok(Some(f.document()))).unwrap().unwrap();
    sessions.begin("b").unwrap();
    let stop = sessions.start("b").unwrap();
    assert!(sessions.begin("c").is_err());
    sessions.cancel("a").unwrap();
    assert!(!stop.cancelled());
    sessions.cancel("b").unwrap();
    assert!(sessions.finish(Err("cancelled".into())).unwrap().is_none());
    sessions.begin("d").unwrap();
    assert!(sessions.finish(Err("failed".into())).is_err());
    assert!(sessions.current(&a.id).is_ok());
    sessions.begin("e").unwrap();
    let b = sessions.finish(Ok(Some(f.document()))).unwrap().unwrap();
    assert!(sessions.current(&a.id).is_err());
    assert!(sessions.close(&a.id).is_err());
    let mut writer = writer;
    writer.write_all(b"growth").unwrap();
    assert!(sessions.current(&b.id).unwrap().fresh().is_err());
    sessions.close(&b.id).unwrap();
    assert!(sessions.current(&b.id).is_err());
}
#[test]
fn cancellation_before_worker_start_and_stale_publication_preserve_ready_file() {
    let sessions = Sessions::default();
    let ready = Fixture::new(row(0, "L", "ready").as_bytes());
    sessions.begin("ready").unwrap();
    let id = sessions
        .finish(Ok(Some(ready.document())))
        .unwrap()
        .unwrap()
        .id;
    sessions.begin("early").unwrap();
    sessions.cancel("early").unwrap();
    assert!(sessions.start("early").unwrap().cancelled());
    assert!(sessions.start("early").is_err());
    assert!(sessions.finish(Ok(None)).unwrap().is_none());
    let changed = Fixture::new(row(0, "M", "changed").as_bytes());
    let mut writer = OpenOptions::new().append(true).open(&changed.0).unwrap();
    sessions.begin("changed").unwrap();
    let candidate = changed.document();
    writer.write_all(b"extra").unwrap();
    assert!(sessions.finish(Ok(Some(candidate))).is_err());
    assert!(sessions.current(&id).unwrap().fresh().is_ok());
    sessions.close(&id).unwrap();
}

#[test]
fn preview_truncation_preserves_valid_utf8() {
    let message = format!("A{}", "界".repeat(64));
    let fixture = Fixture::new(row(0, "L", &message).as_bytes());
    let page = fixture.document().groups(None, 0).unwrap();
    assert_eq!(page.rows[0].message, format!("A{}…", "界".repeat(63)));
}
#[test]
fn empty_file_has_empty_first_pages() {
    let f = Fixture::new(b"");
    let d = f.document();
    assert!(d.buckets(0).unwrap().rows.is_empty());
    assert!(d.groups(None, 0).unwrap().rows.is_empty());
}

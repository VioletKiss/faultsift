use super::{
    document::{Document, Summary},
    error::{CommandError, Reply},
};
use std::sync::{
    Arc, Mutex, MutexGuard, OnceLock, TryLockError,
    atomic::{AtomicBool, AtomicU64, Ordering},
};

#[derive(Default)]
pub(crate) struct Sessions(Mutex<Slot>);
#[derive(Default)]
struct Slot {
    sequence: u64,
    // Retain the current window's highest accepted attempt even after finish.
    // Only publication advances the ready document's sequence.
    last_open: Option<(String, u64)>,
    // Closing a published result must not turn it into a failed open.
    last_open_published: bool,
    pending: Option<Pending>,
    ready: Option<(String, Arc<Document>)>,
}
struct Pending {
    id: String,
    job: Arc<OpenJob>,
    started: bool,
}

#[derive(Default)]
pub(crate) struct OpenJob {
    stop: AtomicBool,
    file: OnceLock<ScanFile>,
    scanned: AtomicU64,
}

struct ScanFile {
    total: u64,
    name: Arc<str>,
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub(crate) struct Progress {
    pub scanned: String,
    pub total: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

#[derive(Debug, serde::Serialize)]
pub(crate) struct RecoverError {
    #[serde(flatten)]
    error: CommandError,
    #[serde(rename = "closeId", skip_serializing_if = "Option::is_none")]
    close_id: Option<String>,
}

impl From<CommandError> for RecoverError {
    fn from(error: CommandError) -> Self {
        Self {
            error,
            close_id: None,
        }
    }
}

impl OpenJob {
    pub fn cancelled(&self) -> bool {
        self.stop.load(Ordering::Acquire)
    }

    pub fn record(&self, scanned: u64, total: u64, name: &Arc<str>) {
        // One worker publishes the file on the initial zero-byte report.
        self.file.get_or_init(|| ScanFile {
            total,
            name: Arc::clone(name),
        });
        self.scanned.store(scanned, Ordering::Relaxed);
    }
}

fn parse_request(request: &str) -> Reply<(&str, u64)> {
    if request.len() > 64 {
        return Err("打开请求无效".into());
    }
    let (client, number) = request.split_once(':').ok_or("打开请求无效")?;
    if client.is_empty() || !matches!(number.as_bytes().first(), Some(b'1'..=b'9')) {
        return Err("打开请求无效".into());
    }
    let attempt = number.parse::<u64>().map_err(|_| "打开请求无效")?;
    Ok((client, attempt))
}

impl Sessions {
    fn lock(&self) -> Reply<MutexGuard<'_, Slot>> {
        self.0.lock().map_err(|_| "会话不可用，请重启应用。".into())
    }
    pub fn begin(&self, request: &str) -> Reply<()> {
        let (client, attempt) = parse_request(request)?;
        let mut slot = self.lock()?;
        let previous = slot.last_open.as_ref().filter(|(id, _)| id == client);
        if previous.is_some_and(|(_, last)| attempt <= *last) {
            return Err("打开请求已失效".into());
        }
        // A failed bridge call can strand a registration before start.
        // Once start wins this lock, only finish may release the worker.
        if slot
            .pending
            .as_ref()
            .is_some_and(|job| job.started || previous.is_none())
        {
            return Err("另一个文件正在打开。".into());
        }
        slot.last_open = Some((client.to_owned(), attempt));
        slot.last_open_published = false;
        slot.pending = Some(Pending {
            id: request.to_owned(),
            job: Arc::default(),
            started: false,
        });
        Ok(())
    }
    pub fn start(&self, request: &str) -> Reply<Arc<OpenJob>> {
        let mut slot = self.lock()?;
        let pending = slot
            .pending
            .as_mut()
            .filter(|p| p.id == request && !p.started)
            .ok_or("打开请求已失效")?;
        pending.started = true;
        Ok(pending.job.clone())
    }
    pub fn progress(&self, request: &str, include_name: bool) -> Reply<Option<Progress>> {
        // A synchronous sample must never wait for the final freshness check.
        let slot = match self.0.try_lock() {
            Ok(slot) => slot,
            Err(TryLockError::WouldBlock) => return Ok(None),
            Err(TryLockError::Poisoned(_)) => return Err("会话不可用，请重启应用。".into()),
        };
        let Some(pending) = slot
            .pending
            .as_ref()
            .filter(|p| p.id == request && !p.job.cancelled())
        else {
            return Ok(None);
        };
        Ok(pending.job.file.get().map(|file| Progress {
            scanned: pending.job.scanned.load(Ordering::Relaxed).to_string(),
            total: file.total.to_string(),
            name: include_name.then(|| file.name.to_string()),
        }))
    }
    pub fn cancel(&self, request: &str) -> Reply<()> {
        if let Some(pending) = &self.lock()?.pending
            && pending.id == request
        {
            pending.job.stop.store(true, Ordering::Release);
        }
        Ok(())
    }
    pub fn finish(&self, result: Reply<Option<Document>>) -> Reply<Option<Summary>> {
        let mut slot = self.lock()?;
        let pending = slot.pending.take().ok_or("没有正在打开的文件")?;
        if pending.job.cancelled() {
            return Ok(None);
        }
        // Both failures concern the selected file, even if another document is still ready.
        let Some(doc) = result.map_err(CommandError::during_open)? else {
            return Ok(None);
        };
        doc.fresh().map_err(CommandError::during_open)?;
        slot.sequence = slot.sequence.checked_add(1).ok_or("会话编号耗尽")?;
        let id = slot.sequence.to_string();
        let summary = doc.summary(id.clone());
        slot.ready = Some((id, Arc::new(doc)));
        slot.last_open_published = true;
        Ok(Some(summary))
    }
    pub fn recover(
        &self,
        request: &str,
        previous_id: Option<&str>,
    ) -> Result<Option<Summary>, RecoverError> {
        let (client, attempt) = parse_request(request)?;
        let mut slot = self.lock()?;
        if !slot
            .last_open
            .as_ref()
            .is_some_and(|(owner, last)| owner == client && *last == attempt)
        {
            return Err(CommandError::Other("打开请求已失效").into());
        }
        if slot.last_open_published {
            let (id, doc) = slot.ready.as_ref().ok_or(CommandError::EXPIRED)?;
            // A stale publication still owns its file until explicit close or replacement.
            doc.fresh().map_err(|error| RecoverError {
                close_id: matches!(error, CommandError::FileChanged(_)).then(|| id.clone()),
                error,
            })?;
            return Ok(Some(doc.summary(id.clone())));
        }
        if slot.ready.as_ref().map(|(id, _)| id.as_str()) != previous_id {
            return Err(CommandError::EXPIRED.into());
        }
        // A negative reply fences both a delayed start and a late finish.
        // Keep a running worker registered until it exits.
        if let Some(pending) = &slot.pending {
            if pending.started {
                pending.job.stop.store(true, Ordering::Release);
            } else {
                slot.pending = None;
            }
        }
        Ok(None)
    }
    pub fn current(&self, id: &str) -> Reply<Arc<Document>> {
        self.lock()?
            .ready
            .as_ref()
            .filter(|(stored, _)| stored == id)
            .map(|(_, doc)| doc.clone())
            .ok_or(CommandError::EXPIRED)
    }
    pub fn close(&self, id: &str) -> Reply<()> {
        let mut slot = self.lock()?;
        if !slot.ready.as_ref().is_some_and(|(stored, _)| stored == id) {
            return Err(CommandError::EXPIRED);
        }
        slot.ready = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_registration_rejects_malformed_stale_and_unrelated_requests() {
        let sessions = Sessions::default();
        for bad in [
            "",
            ":1",
            "a",
            "a:",
            "a:0",
            "a:01",
            "a:+1",
            "a:-1",
            "a:1:1",
            "a:18446744073709551616",
            &format!("{}:1", "x".repeat(63)),
        ] {
            assert!(sessions.begin(bad).is_err(), "{bad}");
        }
        sessions.begin("a:9").unwrap();
        sessions.cancel("a:9").unwrap();
        for bad in ["a:9", "a:8", "b:10", "a:10x", "a:18446744073709551616"] {
            assert!(sessions.begin(bad).is_err(), "{bad}");
        }
        assert!(sessions.start("a:9").unwrap().cancelled());
        assert!(sessions.begin("a:10").is_err());
        sessions.finish(Ok(None)).unwrap();
        assert!(sessions.begin("a:9").is_err());
        sessions.begin("a:10").unwrap();
        assert!(sessions.start("a:9").is_err());
        assert!(!sessions.start("a:10").unwrap().cancelled());
    }

    #[test]
    fn open_registration_can_advance_only_before_start() {
        let sessions = Sessions::default();
        sessions.begin("a:9").unwrap();
        sessions.begin("a:10").unwrap();
        let newest = "a:18446744073709551615";
        sessions.begin(newest).unwrap();
        for old in ["a:9", "a:10", "a:18446744073709551614"] {
            assert!(sessions.begin(old).is_err());
            assert!(sessions.start(old).is_err());
            sessions.cancel(old).unwrap();
        }
        let job = sessions.start(newest).unwrap();
        assert!(!job.cancelled());
        assert!(sessions.start(newest).is_err());
        job.record(7, 8, &"sample.log".into());
        assert_eq!(sessions.progress("a:10", true).unwrap(), None);
        assert_eq!(
            sessions.progress(newest, false).unwrap().unwrap().scanned,
            "7"
        );
        sessions.finish(Ok(None)).unwrap();
        assert!(sessions.begin(newest).is_err());
        assert!(sessions.begin("a:10").is_err());
        sessions.begin(&format!("{}:1", "x".repeat(62))).unwrap();
    }

    #[test]
    fn recovery_retires_only_the_matching_unstarted_registration() {
        let sessions = Sessions::default();
        assert!(sessions.recover("a:1", None).is_err());
        sessions.begin("a:1").unwrap();
        sessions.begin("a:2").unwrap();
        assert!(sessions.recover("a:2", Some("1")).is_err());
        assert!(sessions.recover("a:2", None).unwrap().is_none());
        assert!(sessions.start("a:2").is_err());
        assert!(sessions.begin("a:2").is_err());
        sessions.begin("a:3").unwrap();
        for wrong in ["a:1", "a:2", "a:4", "b:3", "a:03", "a:+3"] {
            assert!(sessions.recover(wrong, None).is_err(), "{wrong}");
        }
        assert!(!sessions.start("a:3").unwrap().cancelled());
    }

    #[test]
    fn sampling_skips_a_busy_session_without_losing_progress() {
        let sessions = Sessions::default();
        sessions.begin("ui:1").unwrap();
        let job = sessions.start("ui:1").unwrap();
        let name = "scan.log".into();
        job.record(0, 32, &name);
        let guard = sessions.lock().unwrap();
        job.record(16, 32, &name);
        assert_eq!(sessions.progress("ui:1", true).unwrap(), None);
        drop(guard);
        let sample = sessions.progress("ui:1", true).unwrap().unwrap();
        assert_eq!(sample.scanned, "16");
        assert_eq!(sample.name.as_deref(), Some("scan.log"));
    }
}

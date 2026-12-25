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

impl Sessions {
    fn lock(&self) -> Reply<MutexGuard<'_, Slot>> {
        self.0.lock().map_err(|_| "会话不可用，请重启应用。".into())
    }
    pub fn begin(&self, request: &str) -> Reply<()> {
        let mut slot = self.lock()?;
        if slot.pending.is_some() {
            return Err("另一个文件正在打开。".into());
        }
        if request.len() > 64 || request.is_empty() {
            return Err("打开请求无效".into());
        }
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
        let Some(doc) = result? else {
            return Ok(None);
        };
        doc.fresh()?;
        slot.sequence = slot.sequence.checked_add(1).ok_or("会话编号耗尽")?;
        let id = slot.sequence.to_string();
        let summary = doc.summary(id.clone());
        slot.ready = Some((id, Arc::new(doc)));
        Ok(Some(summary))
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
    fn sampling_skips_a_busy_session_without_losing_progress() {
        let sessions = Sessions::default();
        sessions.begin("a").unwrap();
        let job = sessions.start("a").unwrap();
        let name = "scan.log".into();
        job.record(0, 32, &name);
        let guard = sessions.lock().unwrap();
        job.record(16, 32, &name);
        assert_eq!(sessions.progress("a", true).unwrap(), None);
        drop(guard);
        let sample = sessions.progress("a", true).unwrap().unwrap();
        assert_eq!(sample.scanned, "16");
        assert_eq!(sample.name.as_deref(), Some("scan.log"));
    }
}

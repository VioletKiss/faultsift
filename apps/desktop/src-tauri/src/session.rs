use super::document::{Document, Reply, Summary};
use std::sync::{
    Arc, Mutex, MutexGuard,
    atomic::{AtomicBool, Ordering},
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
    stop: Arc<AtomicBool>,
    started: bool,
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
            stop: Arc::new(AtomicBool::new(false)),
            started: false,
        });
        Ok(())
    }
    pub fn start(&self, request: &str) -> Reply<Arc<AtomicBool>> {
        let mut slot = self.lock()?;
        let pending = slot
            .pending
            .as_mut()
            .filter(|p| p.id == request && !p.started)
            .ok_or("打开请求已失效")?;
        pending.started = true;
        Ok(pending.stop.clone())
    }
    pub fn cancel(&self, request: &str) -> Reply<()> {
        if let Some(pending) = &self.lock()?.pending
            && pending.id == request
        {
            pending.stop.store(true, Ordering::Release);
        }
        Ok(())
    }
    pub fn finish(&self, result: Reply<Option<Document>>) -> Reply<Option<Summary>> {
        let mut slot = self.lock()?;
        let pending = slot.pending.take().ok_or("没有正在打开的文件")?;
        if pending.stop.load(Ordering::Acquire) {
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
            .ok_or_else(|| "文件会话已关闭或已替换。".into())
    }
    pub fn close(&self, id: &str) -> Reply<()> {
        let mut slot = self.lock()?;
        if !slot.ready.as_ref().is_some_and(|(stored, _)| stored == id) {
            return Err("文件会话已关闭或已替换。".into());
        }
        slot.ready = None;
        Ok(())
    }
}

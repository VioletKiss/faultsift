use faultsift_file_access::{FileAccessOptions, FileSnapshot};
use std::{
    fs::{File, OpenOptions},
    io::{BufWriter, Write},
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};
pub struct Fixture(pub PathBuf);
impl Fixture {
    pub fn write(f: impl FnOnce(&mut BufWriter<File>)) -> Self {
        static N: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "faultsift-patterns-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let mut w = BufWriter::new(
            OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(&path)
                .unwrap(),
        );
        f(&mut w);
        w.flush().unwrap();
        Self(path)
    }
    pub fn bytes(b: &[u8]) -> Self {
        Self::write(|w| w.write_all(b).unwrap())
    }
    pub fn snapshot(&self) -> Arc<FileSnapshot> {
        Arc::new(FileSnapshot::open(&self.0, FileAccessOptions::default()).unwrap())
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        std::fs::remove_file(&self.0).unwrap();
    }
}

mod support;

use faultsift_file_access::{FileAccessOptions, FileSnapshot};
use faultsift_java_parser::{
    ExceptionSummary, HeaderMetadata, JavaHeaderClassifier, JavaLogEvent, JavaLogParser,
};
use faultsift_line_access::PhysicalLineCursor;
use std::{
    hint::black_box,
    mem::size_of,
    sync::Arc,
    time::{Duration, Instant},
};
use support::{
    fixture::{Case, FAMILIES, Family, Fixture, PROFILES, SEED, parse_units},
    identity, scan_cursor, scan_parser, verify,
};

fn sample<T>(scan: impl FnOnce() -> T, expected: &T) -> Duration
where
    T: std::fmt::Debug + Eq,
{
    let before = Instant::now();
    let actual = black_box(scan());
    let elapsed = before.elapsed();
    assert_eq!(&actual, expected);
    elapsed
}

fn measure(case: Case) {
    let fixture = Fixture::create(case);
    let snapshot =
        Arc::new(FileSnapshot::open(&fixture.path, FileAccessOptions::default()).unwrap());
    for chunk in [65536, 1048576] {
        let expected = verify(&fixture, &snapshot, case, chunk);
        let mut parser = [Duration::ZERO; 5];
        let mut cursor = parser;
        for i in 0..parser.len() {
            let p = || sample(|| scan_parser(&snapshot, case, chunk), &expected);
            let c = || sample(|| scan_cursor(&snapshot, chunk), &fixture.expected);
            if i % 2 == 0 {
                cursor[i] = c();
                parser[i] = p();
            } else {
                parser[i] = p();
                cursor[i] = c();
            }
        }
        parser.sort();
        cursor.sort();
        let p = parser[2].as_secs_f64();
        let c = cursor[2].as_secs_f64();
        let mib = expected.physical as f64 / 1048576.;
        println!(
            "ROW {} {} {} {} {} {} {:016x} {:016x} {:.3} {:.3} {:.2} {:.2} {:.0} {:.0}",
            identity(case, &snapshot, chunk),
            expected.physical,
            fixture.expected.content,
            expected.lines,
            expected.events,
            expected.frames,
            expected.checksum,
            fixture.expected.checksum,
            p * 1000.,
            c * 1000.,
            mib / p,
            mib / c,
            expected.lines as f64 / p,
            expected.events as f64 / p
        );
    }
}

fn main() {
    let units = match std::env::var("FS013_UNITS") {
        Ok(s) => parse_units(&s).expect("invalid FS013_UNITS"),
        Err(std::env::VarError::NotPresent) => 16384,
        Err(e) => panic!("{e}"),
    };
    println!(
        "PID {} logical_bytes parser={} cursor={} classifier={} header={} event={} exception={}",
        std::process::id(),
        size_of::<JavaLogParser>(),
        size_of::<PhysicalLineCursor>(),
        size_of::<JavaHeaderClassifier>(),
        size_of::<HeaderMetadata>(),
        size_of::<JavaLogEvent>(),
        size_of::<ExceptionSummary>()
    );
    println!(
        "ROW id physical_bytes content_bytes lines events frames coord_hash content_hash parser_ms cursor_ms parser_MiB_s cursor_MiB_s parser_lines_s parser_events_s"
    );
    for p in PROFILES {
        measure(Case::new(p, Family::Headers, SEED, units));
    }
    for family in FAMILIES.into_iter().filter(|f| *f != Family::Headers) {
        measure(Case::new(PROFILES[2], family, SEED, units));
    }
    let smaller = (units / 4).max(1);
    if smaller < units {
        for family in [Family::Headers, Family::HugeEvent, Family::HugeLine] {
            measure(Case::new(PROFILES[2], family, SEED, smaller));
        }
    }
    // Supplementary process-wide high-water observation, outside every timer.
    #[cfg(windows)]
    if let Ok(out) = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            &format!("(Get-Process -Id {}).PeakWorkingSet64", std::process::id()),
        ])
        .output()
        && out.status.success()
    {
        println!(
            "peak_working_set_bytes {}",
            String::from_utf8_lossy(&out.stdout).trim()
        );
    }
    #[cfg(target_os = "linux")]
    if let Ok(status) = std::fs::read_to_string("/proc/self/status")
        && let Some(line) = status.lines().find(|s| s.starts_with("VmHWM:"))
    {
        println!("{line}");
    }
}

#[path = "../benches/support/mod.rs"]
mod support;

use faultsift_file_access::{FileAccessOptions, FileSnapshot};
use std::{
    fs::File,
    io::{BufReader, Read},
    sync::Arc,
};
use support::{
    fixture::{Case, FAMILIES, Family, Fixture, PROFILES, SEED, parse_units},
    identity, scan_cursor, scan_parser, verify,
};

fn open(f: &Fixture) -> Arc<FileSnapshot> {
    Arc::new(FileSnapshot::open(&f.path, FileAccessOptions::default()).unwrap())
}

#[test]
fn representative_bytes_coordinates_and_identity_repeat() {
    for profile in PROFILES {
        let case = Case::new(profile, Family::Headers, SEED, 17);
        let a = Fixture::create(case);
        let b = Fixture::create(case);
        let mut left = BufReader::new(File::open(&a.path).unwrap()).bytes();
        let mut right = BufReader::new(File::open(&b.path).unwrap()).bytes();
        assert!(
            left.by_ref()
                .map(Result::unwrap)
                .eq(right.by_ref().map(Result::unwrap))
        );
        assert_eq!(a.expected, b.expected);
        let sa = open(&a);
        let sb = open(&b);
        let golden = verify(&a, &sa, case, 13);
        assert_eq!(golden.events, 17);
        assert_eq!(golden.lines, 17);
        assert_eq!(golden, verify(&b, &sb, case, 65536));
        assert_eq!(identity(case, &sa, 13), identity(case, &sb, 13));
        assert_ne!(identity(case, &sa, 13), identity(case, &sa, 65536));

        let changed = Case::new(profile, Family::Headers, SEED + 1, 17);
        let c = Fixture::create(changed);
        assert_ne!(a.expected.checksum, c.expected.checksum);
        assert_ne!(identity(case, &sa, 13), identity(changed, &open(&c), 13));
    }
}

#[test]
fn every_distribution_matches_writer_oracle_before_timing() {
    for family in FAMILIES {
        let case = Case::new(PROFILES[2], family, SEED, 8);
        let fixture = Fixture::create(case);
        let snapshot = open(&fixture);
        let (events, lines, frames) = match family {
            Family::Headers | Family::Malformed => (8, 8, 0),
            Family::Continuations => (8, 104, 0),
            Family::Damaged => (8, 40, 0),
            Family::Arbitrary => (8, 16, 0),
            Family::Stack => (8, 64, 24),
            Family::HugeEvent => (1, 136, 131),
            Family::HugeLine => (1, 1, 0),
            Family::Fallback => (1, 8, 0),
        };
        for chunk in [7, 65536] {
            let result = verify(&fixture, &snapshot, case, chunk);
            assert_eq!(
                (result.events, result.lines, result.frames),
                (events, lines, frames),
                "{family:?}"
            );
            assert_eq!(scan_parser(&snapshot, case, chunk), result);
            assert_eq!(scan_cursor(&snapshot, chunk), fixture.expected);
        }
    }
}

#[test]
fn overrides_are_bounded_before_fixture_creation() {
    for bad in [
        "",
        "-1",
        "0",
        "65537",
        "1.5",
        "9999999999999999999999999",
        " 32",
    ] {
        assert!(parse_units(bad).is_err(), "{bad}");
    }
    assert_eq!(parse_units("1"), Ok(1));
    assert_eq!(parse_units("65536"), Ok(65536));
}

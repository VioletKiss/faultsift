"""Checks for the FS-043 report and the evidence retained alongside it."""

import copy
from pathlib import Path
import unittest
from unittest.mock import patch
import zipfile

from open_performance import ORDERS, check_trial, compare, load, measure, summarize
from summarize_memory import read_samples


class ComparisonTests(unittest.TestCase):
    def test_reversed_order_and_retry(self):
        pairs = []
        for i, order in enumerate(ORDERS):
            pair = {}
            for version in order:
                a = version == "A"
                pair[version] = {
                    "openMs": 100 if a else 100 + i,
                    "MiBperSecond": 10,
                    "cpuMs": 90 if a else 88,
                    "attempt": 2 if i == 1 and a else 1,
                    "recoveryMs": 99 if i == 1 else 4,
                }
            pairs.append(pair)
        result = compare(pairs)
        self.assertEqual(result["medianPairedDelta"], {
            "openMs": 1.5, "openPercent": 1.5, "cpuMs": -2,
        })
        self.assertIsNone(result["pairedDeltas"][1]["firstRecoveryMs"])
        self.assertEqual(result["firstClickPairs"], 3)
        for version in "AB":
            self.assertEqual(result["medians"][version]["firstRecoveryMs"], 4)
        with self.assertRaises(ValueError):
            compare(pairs[:-1])


class EvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).with_name("open-performance-evidence.zip")
        archive = zipfile.ZipFile(path)
        cls.addClassCleanup(archive.close)
        cls.root = zipfile.Path(archive)
        cls.oracle = load(cls.root / "oracle-4.json")
        cls.record = load(cls.root / "4-1-A" / "run.json")
        cls.hashes = load(cls.root / "builds.json")

    def test_full_matrix_and_sampler(self):
        report = summarize(self.root, self.hashes)
        for size in (4, 36):
            self.assertEqual(len(report[size]["runs"]), 4)
            for pair in report[size]["runs"]:
                for trial in pair.values():
                    self.assertGreater(trial["cpuSamples"], 1)
                    self.assertGreater(trial["samples"], trial["partial"])

    def test_rejects_mutated_evidence(self):
        for field, value in (("measurement", "progress"), ("exeSha256", "different"),
                             ("fixtureBytes", 0), ("status", "failed")):
            with self.subTest(field=field), self.assertRaises(ValueError):
                check_trial({**self.record, field: value}, self.oracle, self.hashes["A"])
        changed = copy.deepcopy(self.record)
        changed["checks"][0]["groups"][0]["last"]["start"] += 1
        with self.assertRaisesRegex(ValueError, "sample mismatch"):
            check_trial(changed, self.oracle, self.hashes["A"])

    def test_early_finish_must_have_separate_verification(self):
        run = copy.deepcopy(self.record)
        cancel = run["trials"][-1]
        start = cancel["startMs"]
        cancel["attempt"] = 2
        run["missedCancelAttempts"].append({
            "startMs": start - 1000, "readyMs": start - 500, "attempt": 1,
            "calibrationMs": cancel["calibrationMs"], "calibrationFraction": 0.5,
            "targetDelayMs": cancel["targetDelayMs"], "check": None,
        })
        cancel["targetDelayMs"] = 250
        with self.assertRaisesRegex(ValueError, "unverified missed"):
            check_trial(run, self.oracle, self.hashes["A"])
        run["missedCancelAttempts"][0]["check"] = run["checks"][0]
        check_trial(run, self.oracle, self.hashes["A"])
        cancel["targetDelayMs"] += 1
        with self.assertRaisesRegex(ValueError, "schedule"):
            check_trial(run, self.oracle, self.hashes["A"])

    def test_inconsistent_picker_and_cpu_records(self):
        folder = self.root / "4-1-A"
        changed = copy.deepcopy(self.record)
        changed["fileSelections"][1]["startMs"] += 1
        with self.assertRaisesRegex(ValueError, "picker stamps"):
            measure(folder, changed)
        changed = copy.deepcopy(self.record)
        changed["trials"][-1]["scanActivity"]["cpuDeltaMs"] += 1
        with self.assertRaisesRegex(ValueError, "pre-click CPU"):
            measure(folder, changed)

    def test_phase_without_complete_samples_is_rejected(self):
        folder = self.root / "4-1-A"
        rows = read_samples(folder / "memory.csv")
        opened = self.record["trials"][1]
        for row in rows:
            if opened["startMs"] <= row["utc_ms"] <= opened["endMs"]:
                row["missed"] = 1
        with patch("open_performance.read_samples", return_value=rows):
            with self.assertRaisesRegex(ValueError, "missing complete memory"):
                measure(folder, self.record)


if __name__ == "__main__":
    unittest.main()

"""Replay the v0.1.0 desktop regression evidence without extracting files or running a GUI."""

import hashlib
import json
import math
from pathlib import Path
import unittest
import zipfile

from open_performance import SENTINEL, load, measure


HERE = Path(__file__).parent
EXE = "321ac46cc763b86d72b0302a383191dddc95e6feb911845de90894803a9fa408"


class RegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        archive = zipfile.ZipFile(HERE / "regression-evidence.zip")
        cls.addClassCleanup(archive.close)
        cls.root = zipfile.Path(archive)
        # The three independent oracles predate the desktop changes.
        with zipfile.ZipFile(HERE / "windows-evidence.zip") as small, \
                zipfile.ZipFile(HERE / "windows-low-memory-evidence.zip") as large:
            cls.oracles = {
                "standard": json.loads(small.read("input/oracle.json")),
                "burst": json.loads(small.read("burst/oracle.json")),
                "large": json.loads(large.read("input/oracle.json")),
            }

    def check_investigation(self, check, oracle):
        size = oracle["bytes"]
        counts = {g["logger"]: g["count"] for g in oracle["groups"]}
        self.assertEqual(check["summary"], {
            "name": "rc-desktop.log", "events": oracle["events"], "bytes": size,
            "groups": len(counts), "utc": True, "missing": 0, "invalid": 0,
        })
        self.assertEqual(check["sampleFilterStart"], oracle["buckets"][-1]["start"])
        for bucket, expected in zip(check["buckets"], oracle["buckets"], strict=True):
            totals = {key: counts[key] for key in expected["counts"]}
            self.assertEqual(bucket, {**expected, "globalCounts": totals})
        for group, expected in zip(check["groups"], oracle["groups"], strict=True):
            self.assertEqual(group["logger"], expected["logger"])
            self.assertEqual(group["count"], expected["count"])
            for which in ("first", "last"):
                sample = expected[which]
                start = sample["start"]
                # RC fixtures are ASCII. The first sample at byte zero has forward context.
                pages = [[i, min(i + 8192, size)] for i in range(start, sample["end"], 8192)]
                context = [max(0, start - 8192), start] if start else [8192, 16384]
                self.assertEqual(group[which], {
                    **{k: sample[k] for k in ("firstLine", "lastLine", "start", "end", "sha256")},
                    "pages": pages, "contextPages": [context],
                })

    def test_inputs_after_runs(self):
        fixtures = load(self.root / "fixtures.json")
        for name, oracle in self.oracles.items():
            self.assertEqual(fixtures[name], {
                "bytes": oracle["bytes"], "sha256": oracle["sha256"], "lines": oracle["lines"],
                "finalLF": False, "sampleHashesChecked": len(oracle["groups"]) * 2,
            })

    def test_profiles(self):
        profiles = load(self.root / "recovery/run.json")["profiles"]
        self.assertEqual([p["profile"] for p in profiles],
                         ["springModern", "springClassic", "logback", "log4j2"])
        for report in profiles:
            self.assertEqual((report["events"], report["groups"]), (4, 2))
            modern = report["profile"] == "springModern"
            self.assertEqual(report["axis"], "每分钟 · UTC" if modern else "每分钟 · 日志本地时间")
            hour = "02" if modern else "10"
            self.assertEqual(report["buckets"], [
                {"minute": f"2026-09-03 {hour}:15", "warn": 1, "error": 0, "patterns": 2},
                {"minute": f"2026-09-03 {hour}:16", "warn": 0, "error": 2, "patterns": 2},
            ])
            orders, payments = report["patterns"]
            self.assertEqual([orders["logger"], payments["logger"]], ["orders.Primary", "payments.Worker"])
            for pattern in (orders, payments):
                self.assertEqual((pattern["minuteCounts"], pattern["count"]), ("1 / 2", 2))
            samples = [orders["first"], payments["first"], orders["last"], payments["last"]]
            self.assertEqual([(s["firstLine"], s["lastLine"]) for s in samples],
                             [(1, 1), (2, 6), (7, 7), (8, 12)])
            offset = 0
            for sample in samples:
                self.assertEqual(sample["start"], offset)
                self.assertTrue(offset <= sample["ff00Offset"] < sample["end"] - 1)
                offset = sample["end"]
            self.assertEqual(offset, report["bytes"])

    def test_recovery(self):
        run = load(self.root / "recovery/run.json")
        self.assertEqual(run["status"], "passed")
        self.assertEqual(run["exeSha256"], EXE)
        self.assertEqual(run["patterns"], 16385)
        self.assertEqual(run["fixtureBytes"]["empty"], 0)
        self.assertGreater(run["afterAppendBytes"], run["fixtureBytes"]["old"])
        steps = ["empty", "locked", "retry", "capacity", "dismiss", "stale", "fresh", "closed"]
        for step, check in zip(steps, run["checks"], strict=True):
            self.assertEqual(check["step"], step)
            self.assertEqual((check["width"], check["height"]), (660, 520))
            self.assertLessEqual(check["contentWidth"], 660)
            self.assertTrue(check["tests"]["buttonsFit"])
            self.assertTrue(all(value is True for value in check["tests"].values()))

    def test_desktop_matrix(self):
        previous_end = 0
        for name in ("standard-closed", "standard-shared", "burst-closed",
                     "large-closed", "large-shared"):
            with self.subTest(scenario=name):
                fixture, writer = name.split("-")
                folder = self.root / name
                run = load(folder / "run.json")
                self.assertEqual(run["status"], "passed")
                self.assertEqual(run["exeSha256"], EXE)
                self.assertEqual(run["measurement"], "progress")
                self.assertEqual(run["accessMode"], "idle-writer" if writer == "shared" else "closed-writer")
                self.assertEqual(run["acceptanceMode"], "low-memory" if fixture == "large" else "standard")
                oracle = self.oracles[fixture]
                self.assertEqual(run["fixtureSha256"], oracle["sha256"])
                self.assertEqual(run["fixtureBytes"], oracle["bytes"])
                if fixture == "large":
                    self.assertGreater(oracle["bytes"], run["machine"]["ramBytes"])
                check, = run["checks"]
                self.check_investigation(check, oracle)
                baseline, opened, cancel = run["trials"]
                self.assertEqual([t["kind"] for t in run["trials"]], ["baseline", "open", "cancel"])
                self.assertGreater(baseline["startMs"], previous_end)
                self.assertLessEqual(baseline["endMs"], opened["startMs"])
                self.assertEqual(opened["openMs"], opened["endMs"] - opened["startMs"])
                self.assertLess(opened["endMs"], cancel["startMs"])
                previous_end = cancel["endMs"]
                self.assertEqual(run["missedCancelAttempts"], [])
                self.assertEqual(cancel["attempt"], 1)
                for trial in (opened, cancel):
                    progress = trial["progress"]
                    self.assertGreater(progress["updates"], 1)
                    self.assertTrue(0 < progress["last"] <= oracle["bytes"])
                    self.assertIs(progress["stopping"], trial is cancel)
                self.assertGreaterEqual(cancel["progress"]["last"] * 4, oracle["bytes"])
                self.assertGreater(cancel["scanActivity"]["cpuDeltaMs"], 0)
                self.assertEqual(cancel["delayMs"], cancel["clickedMs"] - cancel["startMs"])
                self.assertTrue(math.isfinite(cancel["responseMs"]) and cancel["responseMs"] >= 0)
                self.assertEqual(cancel["retained"], "sentinel.Ready")
                self.assertEqual(cancel["retainedEvidence"], {
                    "firstLine": 1, "lastLine": 1, "start": 0, "end": len(SENTINEL),
                    "sha256": hashlib.sha256(SENTINEL).hexdigest(),
                })
                # Also recompute the three phases and the pre-click CPU interval from the CSV.
                measure(folder, run)


if __name__ == "__main__":
    unittest.main()

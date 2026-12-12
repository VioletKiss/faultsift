"""Test the FS-045 replay code with synthetic identities, never benchmark results."""

from io import BytesIO
import json
from pathlib import Path
import sys
import unittest
import zipfile

BENCHMARK = Path(__file__).resolve().parents[2] / "benchmarks" / "progress"
sys.path.insert(0, str(BENCHMARK))
from report import compare, summarize


def synthetic_trials():
    # Reuse six chronological FS-043 samples for CI only. Never save this as evidence.
    builds = {
        "A": {"exe": "a" * 64, "js": "1" * 64},
        "B": {"exe": "b" * 64, "js": "1" * 64},
        "C": {"exe": "c" * 64, "js": "2" * 64},
    }
    files = {"builds.json": json.dumps(builds)}
    sources = ("1-A", "1-B", "2-B", "2-A", "3-B", "3-A")
    targets = ("1-A", "1-B", "1-C", "2-C", "2-B", "2-A")
    with zipfile.ZipFile(Path(__file__).with_name("open-performance-evidence.zip")) as archive:
        files["oracle-36.json"] = archive.read("oracle-36.json")
        for src, dst in zip(sources, targets, strict=True):
            run = json.loads(archive.read(f"36-{src}/run.json"))
            run["exeSha256"] = builds[dst[-1]]["exe"]
            run["userAgent"] = "Synthetic replay fixture for CI"
            files[f"{dst}/run.json"] = json.dumps(run)
            for name in ("memory.csv", "phases.json"):
                files[f"{dst}/{name}"] = archive.read(f"36-{src}/{name}")
    return files


def replay(files):
    data = BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    with zipfile.ZipFile(data) as archive:
        return summarize(zipfile.Path(archive))


class ProgressCostsTests(unittest.TestCase):
    def test_signed_contrasts_and_retry(self):
        runs = {
            "C": dict(openMs=105, cpuMs=95, attempt=1, recoveryMs=3),
            "B": dict(openMs=110, cpuMs=89, attempt=1, recoveryMs=4),
            "A": dict(openMs=100, cpuMs=90, attempt=1, recoveryMs=7),
        }
        result = compare("CBA", runs)
        self.assertEqual(result["scan"], dict(openMs=10, cpuMs=-1, firstRecoveryMs=-3))
        self.assertEqual(result["sampling"], dict(openMs=-5, cpuMs=6, firstRecoveryMs=-1))
        runs["A"]["attempt"] = 2
        retried = compare("CBA", runs)
        self.assertIsNone(retried["scan"]["firstRecoveryMs"])
        self.assertEqual(retried["sampling"], result["sampling"])

    def test_six_runs(self):
        results = replay(synthetic_trials())
        self.assertEqual([r["order"] for r in results], ["ABC", "CBA"])
        for result in results:
            self.assertEqual(set(result["runs"]), set("ABC"))
            for run in result["runs"].values():
                self.assertGreater(run["samples"], run["partial"])
                self.assertAlmostEqual(run["cpuCoveragePercent"],
                                       100 * run["cpuSpanMs"] / run["openMs"])

    def test_incomplete_sequence(self):
        files = synthetic_trials()
        for label in ("1-A", "1-B", "1-C", "2-C", "2-B", "2-A"):
            with self.subTest(label=label), self.assertRaises((ValueError, FileNotFoundError, KeyError)):
                replay({k: v for k, v in files.items() if not k.startswith(label + "/")})

    def test_ram_limit_is_in_gib_even_when_fixture_is_slightly_larger(self):
        files = synthetic_trials()
        for size in (0, 36 * 2**30, 1):
            for key in files:
                if key.endswith("/run.json"):
                    run = json.loads(files[key])
                    run["machine"]["ramBytes"] = size
                    files[key] = json.dumps(run)
            error = "host RAM" if size == 1 else "memory conditions"
            with self.subTest(size=size), self.assertRaisesRegex(ValueError, error):
                replay(files)

    def test_mutations(self):
        files = synthetic_trials()
        builds = json.loads(files["builds.json"])
        other = json.loads(files["1-A/run.json"])

        def reject(path, keys, value):
            with self.subTest(path=path, keys=keys):
                data = json.loads(files[path])
                field = data
                for key in keys[:-1]:
                    field = field[key]
                field[keys[-1]] = value
                with self.assertRaises(ValueError):
                    replay({**files, path: json.dumps(data)})

        reject("builds.json", ["C", "js"], builds["B"]["js"])
        reject("builds.json", ["A", "exe"], "invalid")
        reject("oracle-36.json", ["events"], 0)
        trial = "1-B/run.json"
        reject(trial, ["exeSha256"], builds["A"]["exe"])
        reject(trial, ["fixtureSha256"], "0" * 64)
        reject(trial, ["trials", 0, "startMs"], other["trials"][-1]["endMs"])
        reject(trial, ["userAgent"], "changed WebView")
        reject(trial, ["machine", "ramBytes"], other["fixtureBytes"])
        reject(trial, ["checks", 0, "groups", 0, "last", "end"], 0)
        reject(trial, ["trials", 2, "retainedEvidence", "sha256"], "0" * 64)
        reject(trial, ["trials", 1, "openMs"], 0)
        reject("1-A/phases.json", ["phases", 1, "peakBytes", "root_working_set_bytes"], 0)


if __name__ == "__main__":
    unittest.main()

"""Replay the FS-045 progress experiment using the FS-043 timing contract."""

import argparse
import json
from pathlib import Path
import re
import sys
import zipfile

DRIVER = Path(__file__).resolve().parents[2] / "acceptance" / "v0.1.0"
sys.path.insert(0, str(DRIVER))
from open_performance import check_trial, load, measure, require

ORDERS = ("ABC", "CBA")
RAM_LIMIT = 36 * 2**30


def verify_oracle(oracle):
    with zipfile.ZipFile(DRIVER / "open-performance-evidence.zip") as previous:
        require(oracle == json.loads(previous.read("oracle-36.json")), "not the FS-043 fixture")


def compare(order, runs):
    def delta(before, after):
        a, b = runs[before], runs[after]
        first = a["attempt"] == b["attempt"] == 1
        return {
            "openMs": b["openMs"] - a["openMs"],
            "cpuMs": b["cpuMs"] - a["cpuMs"],
            "firstRecoveryMs": b["recoveryMs"] - a["recoveryMs"] if first else None,
        }

    return {"order": order, "runs": runs, "scan": delta("A", "B"), "sampling": delta("B", "C")}


def summarize(root):
    builds = load(root / "builds.json")
    require(set(builds) == set("ABC") and
            all(re.fullmatch("[a-f0-9]{64}", item[key]) for item in builds.values()
                for key in ("exe", "js")) and
            len({item["exe"] for item in builds.values()}) == 3 and
            builds["A"]["js"] == builds["B"]["js"] != builds["C"]["js"],
            "wrong build identities")
    oracle = load(root / "oracle-36.json")
    verify_oracle(oracle)
    result = []
    previous_end = 0
    reference = None
    for index, order in enumerate(ORDERS, 1):
        runs = {}
        for version in order:
            folder = root / f"{index}-{version}"
            run = load(folder / "run.json")
            check_trial(run, oracle, builds[version]["exe"])
            ram = run["machine"]["ramBytes"]
            require(run["acceptanceMode"] == "low-memory" and 0 < ram < RAM_LIMIT,
                    "invalid memory conditions")
            current = (run["machine"], run["userAgent"], run["checks"])
            if reference is None:
                reference = current
            require(current == reference, "environment or evidence differs")
            require(run["trials"][0]["startMs"] > previous_end, "overlap or wrong order")
            previous_end = run["trials"][-1]["endMs"]
            values = measure(folder, run)
            baseline = load(folder / "phases.json")["phases"][0]
            require(baseline["systemPhysicalBytes"]["total"] == ram, "inconsistent host RAM")
            values["cpuCoveragePercent"] = 100 * values["cpuSpanMs"] / values["openMs"]
            runs[version] = values
        result.append(compare(order, runs))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Complete six-run archive from run.py")
    with zipfile.ZipFile(parser.parse_args().archive) as archive:
        print(json.dumps(summarize(zipfile.Path(archive)), indent=2))

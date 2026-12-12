"""Recompute the FS-043 paired comparison from the Windows acceptance evidence."""

import argparse
import hashlib
import json
import math
import re
import zipfile
from pathlib import Path
from statistics import median

from generate_fixture import MIB, header
from summarize_memory import AVAILABLE_PHYSICAL, phase_summary, read_samples


ORDERS = ("AB", "BA", "BA", "AB")
SENTINEL = header("00:05:00.000", "WARN", "sentinel.Ready", "retained session") + b"\n"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def check_trial(run, oracle, exe_sha):
    require(run["status"] == "passed" and run["measurement"] == "paired"
            and run["accessMode"] == "closed-writer", "failed or incompatible trial")
    require(run["exeSha256"] == exe_sha, "wrong executable")
    require((run["fixtureBytes"], run["fixtureSha256"]) == (oracle["bytes"], oracle["sha256"]),
            "wrong input")
    require([t["kind"] for t in run["trials"]] == ["baseline", "open", "cancel"],
            "expected one baseline, open and cancel")
    baseline, opened, cancel = run["trials"]
    duration = opened["openMs"]
    require(baseline["endMs"] <= opened["startMs"] and
            duration == opened["endMs"] - opened["startMs"] > 0, "invalid open interval")
    # verify_desktop.cjs checks pages against disk during each open. Make sure
    # all additional opens were also verified, without counting them as trials.
    check, = run["checks"]
    require(check["summary"]["events"] == oracle["events"] and
            check["summary"]["bytes"] == oracle["bytes"] and
            len(check["groups"]) == len(oracle["groups"]) and
            len(check["buckets"]) == len(oracle["buckets"]), "missing oracle checks")
    for actual, expected in zip(check["buckets"], oracle["buckets"]):
        require(all(actual[k] == v for k, v in expected.items()), "bucket mismatch")
    for actual, expected in zip(check["groups"], oracle["groups"]):
        require(actual["logger"] == expected["logger"] and actual["count"] == expected["count"],
                "pattern mismatch")
        for sample in ("first", "last"):
            require(all(actual[sample][k] == expected[sample][k]
                        for k in ("start", "end", "firstLine", "lastLine", "sha256")),
                    "sample mismatch")
    previous = opened["endMs"]
    target = (duration + 1) // 2
    missed = run["missedCancelAttempts"]
    require(len(missed) <= 2, "unexpected retry count")
    for number, attempt in enumerate([*missed, cancel], 1):
        require(attempt["attempt"] == number and attempt["calibrationFraction"] == 0.5
                and attempt["calibrationMs"] == duration and attempt["targetDelayMs"] == target
                and previous <= attempt["startMs"], "invalid cancellation schedule")
        if attempt is not cancel:
            previous = attempt["readyMs"]
            elapsed = previous - attempt["startMs"]
            require(elapsed > 0 and attempt["check"] == check, "unverified missed cancellation")
            target = max(1, min(target // 2, (elapsed + 1) // 2))
    require(cancel["delayMs"] == cancel["clickedMs"] - cancel["startMs"] > 0
            and cancel["clickedMs"] <= cancel["endMs"]
            and math.isfinite(cancel["responseMs"]) and cancel["responseMs"] >= 0
            and cancel["scanActivity"]["cpuDeltaMs"] > 0
            and cancel["retained"] == "sentinel.Ready", "invalid cancellation evidence")
    require(cancel["retainedEvidence"] == {
        "firstLine": 1, "lastLine": 1, "start": 0, "end": len(SENTINEL),
        "sha256": hashlib.sha256(SENTINEL).hexdigest(),
    }, "wrong sentinel evidence")


def check_timing(run, rows):
    _, opened, cancel = run["trials"]
    selections = run["fileSelections"]
    attempts = [opened, *run["missedCancelAttempts"], cancel]
    require([s["name"] for s in selections] == ["rc-sentinel.log", "rc-desktop.log"] * len(attempts)
            and [s["startMs"] for s in selections[1::2]] == [t["startMs"] for t in attempts],
            "picker stamps differ from trial times")
    # The sampler may have flushed more rows since the click. Check the exact
    # interval visible to the driver when it read the CSV tail.
    activity = cancel["scanActivity"]
    first, last = activity["firstUtcMs"], activity["lastUtcMs"]
    active = [r for r in rows if first <= r["utc_ms"] <= last]
    require(max(cancel["startMs"], cancel["clickedMs"] - 3000) <= first < last
            and len(active) == activity["samples"] >= 2
            and active[0]["utc_ms"] == first and active[-1]["utc_ms"] == last
            and last + active[-1]["sample_ms"] <= cancel["clickedMs"]
            and active[-1]["root_cpu_ms"] - active[0]["root_cpu_ms"] == activity["cpuDeltaMs"],
            "pre-click CPU observations differ from CSV")


def measure(folder, run):
    rows = read_samples(folder / "memory.csv")
    check_timing(run, rows)
    phases = [phase_summary(trial, rows) for trial in run["trials"]]
    baseline, opened, _ = phases
    cpu = opened["observedRootCpu"]
    require(cpu["samples"] >= 2 and cpu["deltaMs"] > 0, "insufficient open CPU data")
    require(all(p["completeSamples"] for p in phases), "missing complete memory samples")
    require(phases == load(folder / "phases.json")["phases"], "phase summary differs from CSV")
    _, opening, cancel = run["trials"]
    duration = opening["openMs"]
    complete = [r for r in rows if not r["missed"]]
    result = {
        "openMs": duration,
        "MiBperSecond": run["fixtureBytes"] * 1000 / MIB / duration,
        "cpuMs": cpu["deltaMs"],
        "cpuSpanMs": cpu["lastSampleUtcMs"] - cpu["firstSampleUtcMs"],
        "cpuSamples": cpu["samples"],
        "targetMs": cancel["targetDelayMs"],
        "clickMs": cancel["delayMs"],
        "attempt": cancel["attempt"],
        "recoveryMs": cancel["responseMs"],
        "missedOpenMs": [m["readyMs"] - m["startMs"] for m in run["missedCancelAttempts"]],
        "minAvailableMiB": min(r[AVAILABLE_PHYSICAL] for r in rows) / MIB,
        "samples": len(rows),
        "partial": len(rows) - len(complete),
        "maxGapMs": max(b["elapsed_ms"] - a["elapsed_ms"] for a, b in zip(rows, rows[1:])),
    }
    for key, base in baseline["peakBytes"].items():
        peak = max(r[key] for r in complete)
        result[key.removesuffix("_bytes")] = {
            "baselineMiB": base / MIB, "peakMiB": peak / MIB, "growthMiB": (peak - base) / MIB,
        }
    return result


def compare(pairs):
    # Always subtract A from B, even when the run order is reversed.
    deltas = []
    first_clicks = []
    for order, pair in zip(ORDERS, pairs, strict=True):
        a, b = pair["A"], pair["B"]
        delta = b["openMs"] - a["openMs"]
        both_first = a["attempt"] == b["attempt"] == 1
        if both_first:
            first_clicks.append(pair)
        deltas.append({
            "order": order,
            "openMs": delta,
            "openPercent": 100 * delta / a["openMs"],
            "cpuMs": b["cpuMs"] - a["cpuMs"],
            "firstRecoveryMs": b["recoveryMs"] - a["recoveryMs"] if both_first else None,
        })
    return {
        "runs": pairs,
        "pairedDeltas": deltas,
        "medianPairedDelta": {
            k: median(d[k] for d in deltas) for k in ("openMs", "openPercent", "cpuMs")
        },
        "firstClickPairs": len(first_clicks),
        "medians": {
            v: {
                **{k: median(p[v][k] for p in pairs) for k in ("openMs", "MiBperSecond", "cpuMs")},
                "firstRecoveryMs": median(p[v]["recoveryMs"] for p in first_clicks)
                if first_clicks else None,
            } for v in "AB"
        },
    }


def summarize(root, hashes):
    require(len(set(hashes.values())) == 2 and
            all(re.fullmatch("[a-f0-9]{64}", h) for h in hashes.values()), "need two distinct hashes")
    results = {}
    previous_end = 0
    environment = None
    for size, mode in [(4, "standard"), (36, "low-memory")]:
        oracle = load(root / f"oracle-{size}.json")
        require(oracle["bytes"] // (1024 * MIB) == size, "wrong fixture size class")
        pairs = []
        expected = None
        for i, order in enumerate(ORDERS, 1):
            pair = {}
            for version in order:
                folder = root / f"{size}-{i}-{version}"
                run = load(folder / "run.json")
                check_trial(run, oracle, hashes[version])
                require(run["acceptanceMode"] == mode, f"{folder}: wrong mode")
                require(run["trials"][0]["startMs"] > previous_end, f"{folder}: wrong order")
                previous_end = run["trials"][-1]["endMs"]
                host = (run["machine"], run["userAgent"])
                if environment is None:
                    environment = host
                if expected is None:
                    expected = run["checks"]
                require(host == environment and run["checks"] == expected,
                        f"{folder}: environment or investigation differs")
                pair[version] = measure(folder, run)
            pairs.append(pair)
        results[size] = compare(pairs)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("sha_a")
    parser.add_argument("sha_b")
    args = parser.parse_args()
    builds = {"A": args.sha_a, "B": args.sha_b}
    if args.root.is_dir():
        report = summarize(args.root, builds)
    else:
        with zipfile.ZipFile(args.root) as archive:
            report = summarize(zipfile.Path(archive), builds)
    print(json.dumps(report, indent=2))

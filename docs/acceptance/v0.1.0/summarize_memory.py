"""Summarize the independent Windows sampler for the UTC intervals in run.json."""

import argparse
import csv
import json
from pathlib import Path


TOTAL_PHYSICAL = "system_total_physical_bytes"
AVAILABLE_PHYSICAL = "system_available_physical_bytes"


def read_samples(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        rows = [
            {key: int(value) for key, value in row.items() if key != "pids"}
            for row in csv.DictReader(file)
        ]
    if not rows:
        raise ValueError("No memory samples")
    if TOTAL_PHYSICAL in rows[0] or AVAILABLE_PHYSICAL in rows[0]:
        if TOTAL_PHYSICAL not in rows[0] or AVAILABLE_PHYSICAL not in rows[0]:
            raise ValueError("Expected both system physical memory columns")
        total = rows[0][TOTAL_PHYSICAL]
        if total <= 0 or any(row[TOTAL_PHYSICAL] != total for row in rows):
            raise ValueError("System total physical memory must be positive and constant")
        if any(not 0 <= row[AVAILABLE_PHYSICAL] <= total for row in rows):
            raise ValueError("System available physical memory out of range")
    for previous, current in zip(rows, rows[1:]):
        if current["utc_ms"] < previous["utc_ms"]:
            raise ValueError("System UTC time went backwards during collection")
        if current["elapsed_ms"] <= previous["elapsed_ms"]:
            raise ValueError("Non-increasing sampler stopwatch")
    return rows


def phase_summary(trial, samples):
    start, end = trial["startMs"], trial["endMs"]
    cpu_until = trial["clickedMs"] if trial["kind"] == "cancel" else end
    if not start <= cpu_until <= end:
        raise ValueError(f"Invalid boundaries for {trial['kind']}")
    # Both the process-tree walk and the CPU counter read must be within the phase.
    rows = [s for s in samples if start <= s["utc_ms"] and s["utc_ms"] + s["sample_ms"] <= end]
    complete = [s for s in rows if s["missed"] == 0]
    # Descendant disappearance does not invalidate the independently observed host CPU.
    cpu = [s for s in rows if s["utc_ms"] + s["sample_ms"] <= cpu_until]
    counters = (
        "root_private_bytes", "root_working_set_bytes",
        "tree_private_bytes", "tree_working_set_bytes",
    )
    summary = {
        "kind": trial["kind"],
        "startMs": start,
        "endMs": end,
        "completeSamples": len(complete),
        "partialSamples": len(rows) - len(complete),
        "missedProcessReads": sum(s["missed"] for s in rows),
        "peakBytes": {k: max((s[k] for s in complete), default=None) for k in counters},
        "maxSampleStartIntervalMs": max(
            (b["elapsed_ms"] - a["elapsed_ms"] for a, b in zip(rows, rows[1:])),
            default=None,
        ),
        "firstSampleAfterPhaseStartMs": rows[0]["utc_ms"] - start if rows else None,
        "lastSampleBeforePhaseEndMs": (
            end - rows[-1]["utc_ms"] - rows[-1]["sample_ms"] if rows else None
        ),
        "observedRootCpu": {
            "cutoffMs": cpu_until,
            "samples": len(cpu),
            "firstSampleUtcMs": cpu[0]["utc_ms"] if cpu else None,
            "lastSampleUtcMs": cpu[-1]["utc_ms"] if cpu else None,
            "deltaMs": cpu[-1]["root_cpu_ms"] - cpu[0]["root_cpu_ms"] if len(cpu) >= 2 else None,
        },
    }
    if AVAILABLE_PHYSICAL in samples[0]:
        # Process-tree churn does not affect an independent system-wide reading.
        available = [s[AVAILABLE_PHYSICAL] for s in rows]
        summary["systemPhysicalBytes"] = {
            "samples": len(rows),
            "total": rows[0][TOTAL_PHYSICAL] if rows else None,
            "firstAvailable": available[0] if rows else None,
            "minAvailable": min(available, default=None),
            "maxAvailable": max(available, default=None),
        }
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run_dir", type=Path)
    args = parser.parse_args()
    rows = read_samples(args.run_dir / "memory.csv")
    run = json.loads((args.run_dir / "run.json").read_text(encoding="utf-8-sig"))
    phases = [phase_summary(trial, rows) for trial in run["trials"]]
    if not phases:
        raise ValueError("No measured trials")
    with (args.run_dir / "phases.json").open("w", encoding="utf-8") as file:
        json.dump({"phases": phases}, file, indent=2)
        file.write("\n")


if __name__ == "__main__":
    main()

"""Time one closed 36 GiB input in the six FS-045 Windows processes."""

import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

from build import ROOT, digest
from report import DRIVER, ORDERS, RAM_LIMIT, check_trial, load, require, summarize, verify_oracle


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    results = ROOT / "results"
    if results.exists() or (ROOT / "evidence.zip").exists():
        raise SystemExit("Existing FS-045 results. Use a fresh build directory.")
    ram = int(subprocess.check_output(["node", "-p", "require('node:os').totalmem()"]))
    require(0 < ram < RAM_LIMIT, "requires less than 36 GiB of physical RAM")
    builds = load(ROOT / "builds.json")
    oracle = load(args.input / "oracle.json")
    verify_oracle(oracle)
    log = args.input / "rc-desktop.log"
    require(log.stat().st_size == oracle["bytes"] and digest(log) == oracle["sha256"],
            "input size or streamed hash mismatch")
    print("Verified 36 GiB fixture", oracle["sha256"], flush=True)
    results.mkdir()
    shutil.copyfile(ROOT / "builds.json", results / "builds.json")
    shutil.copyfile(args.input / "oracle.json", results / "oracle-36.json")
    evidence = ["builds.json", "oracle-36.json"]
    for index, order in enumerate(ORDERS, 1):
        for version in order:
            label = f"{index}-{version}"
            folder = results / label
            exe = ROOT / f"{version}.exe"
            expected = builds[version]["exe"]
            require(digest(exe) == expected, "changed executable")
            print("Starting", label, flush=True)
            subprocess.run(["node", DRIVER / "run_desktop.cjs", exe, args.input, folder,
                            "closed-writer", "low-memory", "paired"], check=True)
            check_trial(load(folder / "run.json"), oracle, expected)
            subprocess.run([sys.executable, "-B", DRIVER / "summarize_memory.py", folder],
                           check=True)
            evidence.extend(f"{label}/{file}" for file in ("run.json", "memory.csv", "phases.json"))
    summarize(results)
    with zipfile.ZipFile(ROOT / "evidence.zip", "x", zipfile.ZIP_DEFLATED) as archive:
        for path in evidence:
            archive.write(results / path, path)


if __name__ == "__main__":
    main()

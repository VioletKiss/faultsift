"""Compare desktop and workspace versions before building a FaultSift release."""

import argparse
import json
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[2]


def check_version(tag):
    manifests = ("package.json", "apps/desktop/package.json", "apps/desktop/src-tauri/tauri.conf.json")
    versions = {path: json.loads((ROOT / path).read_text(encoding="utf-8"))["version"]
                for path in manifests}
    metadata = json.loads(subprocess.check_output(
        ["cargo", "metadata", "--locked", "--offline", "--no-deps", "--format-version", "1"],
        cwd=ROOT,
    ))
    for package in metadata["packages"]:
        versions[package["name"]] = package["version"]
    expected = tag or "v" + versions["package.json"]
    errors = [f"{path} has {version}" for path, version in versions.items()
              if "v" + version != expected]
    if errors:
        raise SystemExit(f"Expected {expected}\n" + "\n".join(errors))
    print(f"{expected} matches all {len(versions)} package and desktop versions.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tag", nargs="?", help="Expected tag, e.g. v0.1.0. Defaults to the root package version.")
    check_version(parser.parse_args().tag)

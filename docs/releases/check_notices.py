"""Check the Windows notice index against the desktop release dependency graph."""

import json
from pathlib import Path
import re
import shutil
import subprocess


ROOT = Path(__file__).resolve().parents[2]
NOTICES = Path(__file__).with_name("THIRD-PARTY-NOTICES.txt")


def run(*command):
    return subprocess.check_output(command, cwd=ROOT, encoding="utf-8")


def dependencies():
    # The CI toolchain enables ANSI color even on pipes, including the (*) suffix.
    tree = run(
        "cargo", "tree", "--color", "never", "--locked", "--target", "x86_64-pc-windows-msvc",
        "-p", "faultsift-desktop", "--features", "tauri/custom-protocol",
        "--edges", "normal,no-proc-macro", "--prefix", "none", "--format", "{p} {l}",
    )
    packages = set()
    for line in tree.splitlines():
        name, version, license_id = line.removesuffix(" (*)").split(" ", 2)
        if name.startswith("faultsift-") and license_id.startswith("("):
            continue  # Local workspace packages show their path after the version.
        packages.add(f"cargo {name} {version.removeprefix('v')} | {license_id}")

    desktop, = json.loads(run(
        shutil.which("pnpm") or "pnpm", "--filter", "@faultsift/desktop",
        "list", "--prod", "--depth", "Infinity", "--json",
    ))
    pending = list(desktop["dependencies"].items())
    while pending:
        name, node = pending.pop()
        package = json.loads((Path(node["path"]) / "package.json").read_text(encoding="utf-8"))
        if (name, node["version"]) != (package["name"], package["version"]):
            raise ValueError(f"Unexpected installed package for {name}")
        packages.add(f"pnpm {name} {node['version']} | {package['license']}")
        pending.extend(node.get("dependencies", {}).items())
    return packages


def check_index(document, expected):
    parts = re.split(r"^\[(N\d{3})\]\n", document, flags=re.M)
    references = set()
    seen = set()
    for ref, section in zip(parts[1::2], parts[2::2], strict=True):
        labels, _, text = section.partition("\n\n")
        if ref in seen or not text.strip():
            raise ValueError(f"Duplicate or empty notice {ref}")
        seen.add(ref)
        for label in labels.splitlines():
            package, _, source = label.partition(" / ")
            if not source:
                raise ValueError(f"Missing source label in {ref}")
            references.add((package, ref))

    entries = set()
    for line in parts[0].splitlines():
        if not line.startswith(("cargo ", "pnpm ")):
            continue
        entry, refs = line.rsplit(" | ", 1)
        if entry in entries:
            raise ValueError(f"Duplicate notice entry for {entry}")
        entries.add(entry)
        package = entry.split(" | ")[0].split(" ", 1)[1]
        links = set(refs.split(", "))
        if ("Apache-2.0" in entry) != ("LICENSE" in links):
            raise ValueError(f"Incorrect Apache license reference for {entry}")
        for ref in links - {"LICENSE"}:
            if (package, ref) not in references:
                raise ValueError(f"Missing notice {ref} for {entry}")
            references.remove((package, ref))
    if references:
        raise ValueError(f"Unreferenced notices {sorted(references)}")
    if entries != expected:
        raise ValueError(f"Missing {sorted(expected - entries)}. Stale {sorted(entries - expected)}")


if __name__ == "__main__":
    packages = dependencies()
    check_index(NOTICES.read_text(encoding="utf-8"), packages)
    print(f"Windows notices match {len(packages)} desktop dependency versions and declarations.")

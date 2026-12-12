"""Build the FS-045 Windows variants from pinned historical sources."""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import zipfile

BASE = "b40fbdf03883c26c755a40c3fa14bcb2ec2a8fe2"
OLD = "00e0532e7d0b98fd4b745e23dab52d3cde4b1a66"
ROOT = Path("target/fs045")
SCAN = (
    "crates/faultsift-core/src/patterns/aggregate.rs",
    "crates/faultsift-core/src/timeline.rs",
    "crates/faultsift-java-parser/src/parser.rs",
    "crates/faultsift-line-access/src/cursor.rs",
)
ADAPTER = "apps/desktop/src-tauri/src/document.rs"
VIEW = "apps/desktop/src/OpenProgress.tsx"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def variant(source, version):
    """Return the six controlled sources. Never patch the working checkout."""
    files = {path: source.read(path) for path in (*SCAN, ADAPTER, VIEW)}
    if version in "AB":
        start = b"\n    timer = window.setTimeout(poll, pollMs);"
        if files[VIEW].count(start) != 1:
            raise ValueError("unexpected poll startup")
        files[VIEW] = files[VIEW].replace(start, b"\n    if (false) " + start.lstrip())
    if version == "A":
        for path in SCAN:
            files[path] = subprocess.check_output(["git", "show", f"{OLD}:{path}"])
        callback = b"            |scanned| job.record(scanned, snapshot.len().get()),\n"
        if files[ADAPTER].count(callback) != 1:
            raise ValueError("unexpected observer")
        files[ADAPTER] = files[ADAPTER].replace(callback, b"").replace(
            b"build_timeline_with_progress", b"build_timeline"
        )
    return files


def main():
    root = ROOT.resolve()
    root.mkdir(parents=True)
    src = root / "src"
    src.mkdir()
    archive = root / "base.zip"
    subprocess.run(["git", "-c", "core.autocrlf=false", "archive", "--format=zip",
                    f"--output={archive}", BASE], check=True)
    pnpm = shutil.which("pnpm.cmd")
    if not pnpm:
        raise SystemExit("Run on Windows with pnpm on PATH")
    builds = {}
    with zipfile.ZipFile(archive) as source:
        source.extractall(src)
        subprocess.run([pnpm, "install", "--frozen-lockfile"], cwd=src, check=True)
        for version in "ABC":
            files = variant(source, version)
            for path, data in files.items():
                dest = src / path
                if dest.read_bytes() != data:
                    dest.write_bytes(data)
            subprocess.run([pnpm, "build"], cwd=src, check=True)
            script, = (src / "apps/desktop/dist/assets").glob("index-*.js")
            # The Tauri build script must embed this iteration's frontend.
            (src / "apps/desktop/src-tauri/build.rs").touch()
            subprocess.run(["cargo", "build", "--offline", "--locked", "--release",
                            "-p", "faultsift-desktop", "--features", "tauri/custom-protocol",
                            "--target-dir", str(root / "cargo")], cwd=src, check=True)
            exe = root / f"{version}.exe"
            shutil.copyfile(root / "cargo/release/faultsift-desktop.exe", exe)
            builds[version] = {"exe": digest(exe), "js": digest(script)}
            print(version, builds[version], flush=True)
    if builds["A"]["js"] != builds["B"]["js"] or builds["B"]["js"] == builds["C"]["js"]:
        raise ValueError("unexpected frontend builds")
    (root / "builds.json").write_text(json.dumps(builds, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

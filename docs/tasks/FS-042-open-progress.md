# FS-042: Large log open progress and cancellation feedback

- Status: Implemented
- Owner: Codex
- Roadmap stage: M6 follow-up
- Related ADRs: 0003 through 0008

## Goal

Show how many bytes of a local log have been scanned and keep cancellation understandable until the worker finishes.

## Context

Event counts can stall inside a giant line. Summing reads double-counts pattern replay. Use the physical scanner's consumed buffer boundaries, including terminators and header lookahead. An offset measures the sequential pass only. Aggregation, sorting and validation can continue after EOF.

## In Scope

Thread an optional observer through the cursor, Java parser and timeline. Sample the latest request-scoped counters in the desktop and show cancellable progress for both first open and replacement.

## Out of Scope

ETA, partial results, resumable scans, new file access policies, resource budgets, permissions and release changes.

## Dependencies

FS-040 session publication and FS-041 positioned reads.

## Technical Constraints

Keep existing APIs and cancellation checkpoints. Use one pass and constant additional memory. Keep timings and UI state outside core. Prefer polling a single latest value over queuing worker notifications when the webview is busy.

## Acceptance Criteria

- Sequential bytes increase monotonically through the final short buffer to captured length. No prefetch, pattern rereads or old session queries contribute. Use decimal strings over IPC and exact integer arithmetic in the UI.
- Show preparation before a sample, scanned bytes / total and percentage during scanning, and finalization at EOF. Empty files have no percentage. Never infer publication from the byte count.
- Poll after registration with 200 ms between a response and the next request and at most one in flight per active open. A progress read failure cannot abort analysis. Terminal results bypass polling.
- On cancel freeze the latest reading, show cancellation pending, disable repeat cancellation and prevent another open or close. A failed cancel command allows retry. The worker result decides publication, including a completion that won the race. Ignore late replies.
- Cancellation or error keeps the prior investigation usable. Success replaces it once. Stop polling on cancellation, completion or unmount.

## Test Cases

Split CRLF, empty lines, binary bytes, giant unterminated lines, repeated groups, empty files, stale snapshots, counters above 2^53, delayed responses, early and late cancellation, retry and session replacement.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Exercise the Windows release desktop on closed 4 and 36 GiB RC fixtures. Check visible progress, oracle results, cancellation, fresh access to the previous file, sampled memory and timing against FS-041 observations. Require independent review and Windows, Ubuntu and frontend CI for the pushed commit.

### Windows reproduction

Use the [FS-041 fixture commands](../acceptance/v0.1.0/windows-reads.md) to prepare `target/fs041/input-4` and `target/fs041/input-36` or reuse equivalent RC inputs. Run on a machine with less than 36 GiB of physical memory and use fresh output directories.

```powershell
$driver = "docs/acceptance/v0.1.0"
$exe = "target/release/faultsift-desktop.exe"
node "$driver/run_desktop.cjs" $exe target/fs041/input-4 target/fs042-4-final closed-writer standard progress
python "$driver/summarize_memory.py" target/fs042-4-final
node "$driver/run_desktop.cjs" $exe target/fs041/input-36 target/fs042-36-final closed-writer low-memory progress
python "$driver/summarize_memory.py" target/fs042-36-final
```

The `progress` mode opens each log once and cancels a second open when the displayed byte count reaches at least 25%. The time-based calibration fields remain for compatibility. The driver checks the visible total, monotonic count, percentage and disabled cancel control. It records distinct increases in `run.json`. The last UI sample can precede EOF because publication does not wait for another poll. Core tests verify the exact final offset.

### Local evidence

Windows release build `0f663a0068ed47246cd46173dfec7e69fddcdd66f6d2273ed216343e545b8ac3` (SHA-256), one open and one cancellation per fixture. Both passed the oracle checks for buckets, groups and first/last evidence. Both read the original 116-byte sentinel again after cancellation.

| Fixture | Open | Visible increases during open | Bytes shown at cancellation | Click to recovery |
|---|---:|---:|---:|---:|
| 4 GiB | 13.704 s | 65 | 1,164,378,112 | 3.9 ms |
| 36 GiB | 129.273 s | 612 | 9,679,601,664 | 3.5 ms |

Memory in MiB. Baseline uses complete samples within the initial two-second phase. Peaks use all complete samples in each run. One process read was missed in the 36 GiB run. Sampling can miss transient peaks.

| Fixture | Host working set baseline / peak | Host private peak | Tree working set baseline / peak | Tree private peak |
|---|---:|---:|---:|---:|
| 4 GiB | 28.95 / 73.93 | 27.66 | 388.20 / 504.33 | 243.91 |
| 36 GiB | 28.85 / 73.52 | 27.41 | 383.38 / 514.74 | 235.73 |

Compared with the [FS-041 scan trials](../acceptance/v0.1.0/windows-reads.md), host peaks rose from 68.79 and 69.47 MiB, with higher startup baselines. Host working set growth was 44.98 and 44.67 MiB, compared with historical ranges of 42.67–43.72 and 42.52–44.76 MiB. Cancellation remained within a few milliseconds. Both open times exceeded the historical maxima of 13.410 and 122.598 s. Cache and system load were uncontrolled. These single observations cannot isolate the cost of progress reporting.

## Expected Files

Line cursor, parser, core aggregation and timeline, desktop session and views, tests and acceptance driver.

## Risks

Slow storage and webview scheduling can delay feedback. Keep cancellation independent of sampling. Compare measurements on the same machine without setting absolute performance gates.

## Open Questions

None.

## Review Focus

Boundary accounting, no extra reads, request isolation, cancellation versus publication and bounded polling.

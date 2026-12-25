# FS-097: Identify the pending log in scan progress

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let an investigator verify the selected filename during a long scan, including while continuing to read the previous file.

## Context

The replacement banner distinguishes a new file but only the ready session has a name. Publishing the pending name as the current heading would misidentify the visible evidence. A new command or event would add another lifecycle. Use the existing request-scoped progress reply and ask for the name until it has been received once.

## In Scope

Provide the selected basename in the progress response on demand. Keep it with the pending scan and present it with visible direction labels, compact layout and a complete safe tooltip. Cover cancellation, retry and obsolete samples.

## Out of Scope

Full paths, new commands or permissions, changes to the picker, log content, analysis, sampling interval or progress accounting, large-file benchmarking and persistent history.

## Dependencies

Continue FS-096. Preserve FS-042 accounting, FS-074 focus, FS-086 filename presentation, FS-095 repeat handling and FS-096 progress visibility.

## Technical Constraints

Use only the file_name component with the same display conversion as the ready summary. Share the immutable total and name for one job. No name work, locking or heap allocation on repeated scan reports. Preserve nonblocking sampling, bounded counters, one poll at a time and the 200 ms delay. Use the existing open_progress call with an includeName flag. Do not retransmit the name after a usable sample or issue an extra request. Do not log original paths or content.

## Acceptance Criteria

- Return no pending name before a sample, for another request, on contention, after cancellation or after completion. A requested sample contains only the display basename and the exact scanned and total decimal strings. A counters-only response omits the name.
- An initial open and replacement show the name once it arrives. Retain the same name across later samples, finalization and cancellation pending. Poll failures and missing samples must not prevent acquisition. The next request must not inherit an earlier name.
- Keep the current file and selected evidence independent. Only successful publication changes the ready heading. Retire the pending name on cancellation, failure or success. Ignore late responses.
- Render visible codes for direction controls and no raw direction controls in the progress name or tooltip. Keep a compact, accessible full name, exact counts and visible Cancel across desktop widths. Do not move focus or shift the reader as samples advance.

## Test Cases

Non-ASCII names, long names, multiple directional controls, exact large counters, empty input, failed and missing polls, simultaneous old investigation, stopping and retry, delayed old sample, publication and failed replacement.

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
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs097-nav-1
git diff --check
```

Verify the pending name, controls, progress visibility and focus in Windows WebView2 at compact widths using small synthetic data. Exercise the adapter separately with real files. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed on Windows, including 244 workspace tests plus eight child executions, 136 frontend tests, 18 navigation driver tests and 50 desktop navigation checks.

An additional WebView2 probe observed the original commands through the native picker at 660 × 520. A 48 MiB synthetic log produced two samples before a real cancellation and five on a fresh open through publication. Each scan returned the basename exactly once. Cancellation preserved the previous heading, selected pattern and evidence. The fresh open published 393,216 events.

Separate local probes used the real picker for the retained file and controlled replacement replies for a long name with three direction controls, counters near the unsigned 64-bit limit and a failed cancellation. All 17 checks passed at each of 660 × 520, 691 × 650, 960 × 768 and 1280 × 768. The full annotated name remained available in the tooltip when clipped. No multi-GiB benchmark was run.

## Expected Files

Desktop job, document, command, API and progress presentation, shared direction labeling as needed, related tests, style and this record.

## Risks

Leaking a directory, naming the wrong generation, repeating metadata in every reply, omitting a name after an unsuccessful poll, confusing evidence identity, clipping controls or moving the reader.

## Open Questions

None.

## Review Focus

Privacy of the basename, scan path and polling overhead, cancellation ownership, stale replies, direction annotations and layout.

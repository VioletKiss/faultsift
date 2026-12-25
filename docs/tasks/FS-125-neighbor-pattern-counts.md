# FS-125: Show pattern counts for adjacent active minutes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Compare the selected pattern's activity across the previous, current and next active minutes without leaving the current evidence.

## Context

The scoped step controls from FS-050 and FS-081 identify the next and previous occupied minutes of this exact pattern. Their distances describe the spacing but give no indication of the number of occurrences at either destination. Reading target pattern pages speculatively would fetch unnecessary previews. The desktop already finds each target's exact row in the sorted minute slice to determine its page.

## In Scope

Include the matched row's exact occurrence count with each available pattern_neighbors target and display it together with the existing distance. Preserve the stable action name and expose the count, distance and timestamp with axis in the accessible description.

## Out of Scope

Changing the global activity anchors or source page responses, ranking or inferring severity, new indices, core changes, file scans, changing progress, automatic navigation, new dependencies or large-log runs.

## Dependencies

Continue verified FS-124 and its scoped navigation and evidence handling. Use the sparse timeline's verified pattern identity.

## Technical Constraints

Use the same binary search result for position and count. Keep the previous and next target fields start, timelinePage and patternPage, adding count as a decimal string only to those targets. Preserve the existing current count and global page. No extra IPC calls, file reads, scans or retained results. No lossy conversion of counts to Number.

## Acceptance Criteria

- For every available direction, show the exact scoped occurrence count for that pattern at that destination before navigation. Exclude untimed events, other patterns, and intervening buckets. Keep endpoints unambiguous without a fabricated zero.
- Keep the time, axis and direction in the description alongside the count. Clear obsolete information during lookup, error and retirement. Retry and late responses respect the current selection.
- Preserve keyboard focus, page destinations, visible labels, current minute summary, source selection, scroll and byte marker. Keep all digits readable at compact widths without displacing a pattern between the clicks of a double-click.
- Keep the source and global activity payloads unchanged. Retain existing sparse lookup and request counts.

## Test Cases

Out-of-order input, unrelated activity, distinct neighboring counts and minute totals, sparse and cross-page destinations, UTC and log-local axes, endpoints, pending and failed reads, counts above 2^53, repeated stepping and evidence continuity.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs125-nav-1
git diff --check
```

Compare the preceding build with the Windows release build at 660×520 and 691×650 on a small synthetic file. Check real previous and next counts before stepping, distances, visible and accessible descriptions, endpoints, focus, double-click and evidence continuity. Exercise extreme decimal strings in an isolated rendering check. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 253 Rust workspace tests, 190 frontend tests, 39 driver tests and 106 release navigation checks. Two Rust and seven frontend cases exposed missing counts on the preceding implementation. Nine frontend cases also passed in each of America/Los_Angeles and Asia/Shanghai.

WebView2 at 660×520 and 691×650 used 18 out-of-order events on each axis (2,086 bytes UTC and 1,283 bytes log-local). The selected pattern occurred 1, 2, 3 and 5 times in minutes containing 2, 3, 4 and 6 occurrences across all patterns. An additional untimed occurrence contributed to the global total only. Across 56 checkpoints per build, 84 available directions gained the expected visible and accessible counts. All 112 accessible descriptions matched. Double-click drift was zero. Each scenario retained its byte-zero marker and hex scroll position across eight steps and two endpoint activations, with the same 26 calls from minute selection onward as the baseline.

Four separate rendering runs injected u64::MAX only into the neighbor counts returned to the UI. All 24 counts fit and were described exactly. All twelve logs retained their original hashes and could be locked exclusively after exit.

## Expected Files

Desktop document adapter and tests, typed frontend API, investigation controls and styles, frontend tests and this task.

## Risks

Confusing a minute's total with the scoped count, swapping directions, numeric rounding, moving the keyboard target and showing stale values.

## Open Questions

None.

## Review Focus

Exact row identity, bounded response, unchanged evidence and anchor contracts, accessible direction and count, narrow layout and stale response handling.

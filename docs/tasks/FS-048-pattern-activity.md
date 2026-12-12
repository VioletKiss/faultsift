# FS-048: Show the selected pattern's activity over time

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Explain when a selected failure pattern was active, even when timestamps are out of file order or the user selected one minute.

## Context

Global sample buttons follow physical file order. Inferring a chronological range from those samples can be wrong. The ready sparse timeline contains exact per-pattern occurrence counts. Computing a compact summary only when a pattern is selected avoids per-page scans, permanent per-group metadata and unbounded IPC.

## In Scope

A core query, a typed session-scoped adapter read and a compact activity summary alongside the selected pattern's original evidence.

## Out of Scope

New file scans, per-bucket sample storage, anomaly scoring, changes to identity or time semantics, chronological reordering of file samples and changes to the progress interval.

## Dependencies

FS-030 timeline, FS-040 source navigation, FS-044 recovery and FS-046/047 time and pattern navigation.

## Technical Constraints

Use only the existing immutable sparse activity and pattern count. One linear traversal of at most the configured pair budget per selection, constant scratch and result space. Use the blocking read path with session and snapshot checks. Counts crossing IPC are decimal strings, except the resource-bounded number of occupied minutes. Preserve the existing UTC or local civil time axis.

## Acceptance Criteria

- Report the first and last active minutes, number of occupied minutes, earliest busiest minute with count and exact untimed occurrence count across the entire file for the selected group.
- Gaps do not count as active. Distinguish all-untimed activity from a real epoch bucket, and reject unknown indices. Keep global sample order and minute-scoped pattern counts unchanged.
- Read activity only on selection or explicit retry. Switching samples, paging through source or toggling hex never repeats analysis. Replacing a selection ignores obsolete results. A failed activity read can be retried independently. A current stale/expired reply retires the session as for other panels.
- Make scope and timezone explicit. Fit the 660 px desktop layout.

## Test Cases

Reverse order, sparse groups with ties, negative and zero bucket starts, invalid times, single-minute and all-untimed groups, invalid index, retry, late responses and global evidence within a minute filter.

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

Use small synthetic logs through the Windows native picker at 660 px to check scoped activity, time order, peak, untimed occurrences and file-order evidence. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

For a focused desktop check, place six occurrences of one pattern in file order with UTC minutes +17, +17, 0, invalid, 0 and -1 relative to the Unix epoch. Add two invalid dates for a different pattern. At 660 × 520, expect three active minutes, a two-occurrence peak at 0 (earliest tie), one untimed occurrence and file-order samples 1 and 6. Filter to minute 0 and reselect the pattern. The row should read 2 / 6 with the same global activity and samples. Return to all time and select the second pattern. Only two untimed occurrences and no peak should be shown.

## Expected Files

Core timeline and tests, desktop adapter, IPC types, investigation panel, styles, tests and this contract.

## Risks

Unreliable timestamps and timezone assumptions can misstate incident duration. Active minutes are occupied buckets. A chronological peak does not identify the file's first or last sample.

## Open Questions

None.

## Review Focus

Correct group identity and totals, time order versus file order, no re-reads of log contents for activity, bounded memory and session-safe evidence.

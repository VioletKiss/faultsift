# FS-129: Compare counts at the first, peak and last active minutes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Let a reader compare how often the selected pattern occurred at its earliest, busiest and latest active minute before leaving the original evidence.

## Context

The activity summary shows a count only at the peak. The other endpoints require changing the scope to inspect their counts. File-order samples can differ from the earliest and latest active minutes, and unrelated patterns contribute to total bucket counts. The adapter already locates the exact scoped row for every destination.

## In Scope

Return the earliest and latest occurrence counts with the existing pattern_activity range. Include the count in each distinct activity button and its accessible name. Cover sparse, overlapping and out-of-order cases and retain navigation and source continuity.

## Out of Scope

Core algorithms, additional reads or scans, global timeline peaks, adjacent controls, evidence responses, progress, new dependencies, large-log measurements and releases.

## Dependencies

FS-049 activity destinations, FS-125 scoped row counts, FS-127 minute focus and verified FS-128 desktop checks.

## Technical Constraints

Add firstCount and lastCount as decimal strings alongside the existing range.count for the peak. Keep each minute target shape shared with sampleMinute unchanged. Reuse minute_target_with_count for both endpoints and the current core peak tie policy. Preserve bounded work, request order and page sizes. No new command or prefetch.

## Acceptance Criteria

- Show the exact count for this pattern at each active endpoint, with timestamp, action label and UTC or log-local axis in its accessible name. Preserve exact decimal formatting above the safe integer limit.
- Use one button per distinct destination. Keep the combined peak label when it overlaps one endpoint, the single peak action for one active minute and no actions for all-untimed activity.
- Exclude untimed occurrences and unrelated groups from endpoint counts. Verify counts against the actual scoped rows, including sparse and later pages and out-of-order samples.
- Preserve selected row focus, global evidence, source position and request sequence. Avoid clipping or horizontal overflow in a compact window.

## Test Cases

Three unequal counts, combined labels at either end, ties, one or zero destinations, pre-epoch and invalid times, next-page targets, unrelated groups, large decimals, keyboard jumps and repeat visits.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs129-nav-1
git diff --check
```

Compare a small Windows WebView2 fixture with the preceding executable. Verify real scoped counts, accessible names, compact layout, keyboard navigation and preserved evidence. Include UTC and log-local times and an isolated large-decimal rendering check. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 254 workspace tests, 207 frontend tests, 41 portable driver tests and all 113 Windows navigation checkpoints. Four focused Rust tests and two frontend tests detected the missing endpoint counts before the change.

Each Windows comparison used 98 synthetic events, 48 occupied minutes and 22 groups. With both Spring UTC and Logback local timestamps, the selected pattern had 2, 5 and 3 matches in minutes with 22, 6 and 24 total matches. One additional occurrence had invalid time. The first sample in file order was in the latest minute. Previously only the peak showed its count. All three buttons now matched the actual scoped results on timeline pages 1, 2 and 3 and pattern pages 2, 1 and 2. Each axis retained the same 13 calls, sample, marked hex byte and reader scroll position after five jumps and three arrow-key round trips.

Across 24 real states and two isolated display cases, all 78 WebView2 accessibility names and rendered labels matched. The isolated cases injected decimal strings up to 18,446,744,073,709,551,615 into the activity response only. All counts fit at 660×520 and 691×520.

Replayed 39 direct reader jumps across three viewport sizes. All selected rows and keyboard indicators fit, with the same 29 calls per size. Delaying the activity response until after locating a byte shifted the marker down by 22 px on both builds at all three sizes. It stayed visible and focused in the same reader with unchanged scroll offsets.

## Expected Files

Desktop document adapter and tests, API types, investigation view and frontend tests, styles if needed and this task.

## Risks

Displaying whole-minute totals, counting file-order samples, losing precision, adding duplicated actions or shifting the reader after a late response.

## Open Questions

None.

## Review Focus

Matched rows and page selection, exact string transport, overlap rules, responsive layout, keyboard behavior and unchanged resource usage.

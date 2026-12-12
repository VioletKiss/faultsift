# FS-061: Locate the most frequent pattern of a selected minute

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Go directly from a minute containing many patterns to the pattern with the most occurrences in that minute and its original evidence.

## Context

FS-060 distinguishes the total number of matches from the number of different groups. Groups retain first-occurrence index order. The most frequent group can be beyond the first twenty visible rows, and the global count may tell a different story. Reordering rows would break established navigation. Find a single target in the existing scoped activity instead.

## In Scope

A bounded core query for a single bucket, optional navigation coordinates on the existing scoped pattern reply, a shortcut in the pattern header and tests for cross-page selection and focus.

## Out of Scope

Sorting, a ranked list, global leaderboards, new sampling rules, new commands, more file reads to identify the target, changes to parsing, severity, progress, scan or resource limits.

## Dependencies

Continue the verified FS-060 investigation, preserving exact M4 group identities and M5 time buckets, FS-047 paging, FS-049/050 scoped navigation and FS-059 original evidence labels.

## Technical Constraints

In core, inspect only the chosen bucket's occupied pattern entries in order. Use constant working space and exact u64 counts, with at most 16,384 groups in a desktop minute. No scan across all minutes, file reads, sorting or new index. Return the global group index and position within that minute, occurrence count and tie status. Desktop maps position to page and serializes counts as decimal strings. Keep 20-row pages.

## Acceptance Criteria

- In a selected minute with multiple groups, offer a direct jump when the highest count is greater than one. Use the minute count even when the global leader differs. Never offer a shortcut for an unfiltered list, zero or one group, or a minute containing only singletons.
- Preserve the first group in existing scoped order on ties. Identify ties explicitly, explain the choice and display the exact count. Do not change row order, minute or timeline page.
- Jump to the correct row and select it, loading its normal global evidence and nearby activity. Focus and reveal the row. On the same page do not re-fetch the list. Repeating on the selected group must preserve current evidence and avoid new reads.
- If the target is on another page fetch only that page. Clear previous evidence as on ordinary pattern paging. Support retry, discard obsolete replies and avoid moving focus away from another control when a response is late.
- Retain previous timeline, pager, source and active-minute navigation on a compact desktop.

## Test Cases

No matches, one group, all singletons, a later maximum after an initial tie, ties across pages, sparse group indices, exact large counts, local versus global count, repeated jump, retry, user focus change, superseding minute selection and first and last evidence.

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
git diff --check
```

On Windows use a small synthetic file with a target beyond the first pattern page. Check the selected minute, actual row, keyboard focus, first and last evidence, repeated navigation and tie behavior. Repeat standard desktop navigation. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

The 20,943-byte Windows fixture contained 52 patterns across 21 minutes. At 00:16 the winner was the 50th global group but the 39th in the filtered list. At 00:17 three groups tied at three events each, occurring in reverse global order. Both 660 × 520 and 691 × 650 passed 15 checks including first-in-list tie resolution, same-page focus, repeated jumps with last-sample hex evidence and shortcut suppression. The separate standard navigation scenario passed 15 checks.

## Expected Files

Core timeline and tests, desktop document adapter, command type, tests, typed response, pattern list and styles, frontend tests and this task.

## Risks

A global index cannot be used as a scoped position. The summary refers to the selected minute while original samples remain global. A delayed jump can overwrite a later selection unless tied to the original scope and page.

## Open Questions

None.

## Review Focus

Precise comparison, tie behavior, bounded per-minute work, correct global identity, no reordering or stale selection and visible focus.

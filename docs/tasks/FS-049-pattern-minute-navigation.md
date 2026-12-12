# FS-049: Locate a selected pattern's active minutes

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0007, 0008

## Goal

Jump from a pattern's first, last or busiest minute into its timeline context without losing the global evidence under investigation.

## Context

FS-048 reports occupied minutes. A timestamp alone does not reveal its page in a sparse timeline or the selected pattern's position within a filtered page. Sending all bucket keys or stepping through pages would scale with result size. Resolve the three anchors in the existing adapter response by binary search of the sorted slices that back both pagers. Keep page sizes out of the core.

## In Scope

Extend the typed activity response and provide keyboard-accessible minute actions. Coordinate the two pagers, minute filter and selected pattern. Preserve ordinary selection and paging behavior.

## Out of Scope

Per-minute evidence, extra log scans or indices, new core algorithms, changing sample order, time or aggregation semantics, changing the 200 ms interval or adding dependencies.

## Dependencies

FS-046 peak navigation, FS-047 pagers and FS-048 pattern activity. Start from the verified FS-048 branch.

## Technical Constraints

Use the same 16-minute and 20-pattern page sizes as existing queries. Look up each minute in occupied time order and each global group index in that exact minute's group slice. Return constant-size navigation metadata. Retain decimal occurrence counts. Keep session and snapshot checks, bounded pages and obsolete-response isolation.

## Acceptance Criteria

- Each distinct active endpoint or peak offers one action. Combine labels for overlapping destinations. All-untimed patterns offer no minute action. Keep UTC or log-local labels and exact counts.
- Activate a destination to select its minute, reveal the timeline row and the same group in the filtered pattern list, including beyond page one. Move keyboard focus to the timeline on activation. A late result never takes focus back from another control.
- Preserve the global sample, source page and text/hex view across activity jumps, with no new activity or source read. Repeating the destination reveals it without duplicate reads. Scope counts come from the filtered page.
- A page read failure remains retryable. Obsolete results and failures must not replace current data. Current stale/expired responses retire the session. Ordinary timeline and pattern paging still clear incompatible selections.

## Test Cases

Sparse minutes with gaps, pre-epoch, epoch and ties, a later timeline page, a scoped group index differing from its global page, duplicate targets, large counts, rapid jumps, delayed failure, retry and a narrow layout.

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

Exercise keyboard navigation in a Windows release build at 660 × 520 with small synthetic fixtures spanning both page boundaries. Check row visibility within each list, selected identity, scoped counts and preservation of evidence. Require independent review and Windows, Ubuntu and frontend CI for the pushed commit.

For a repeatable case use 48 occupied minutes spaced seven minutes apart. Put the 46th global pattern in minutes 16, 32 and 48 with counts 1, 5 and 2. Include 39 earlier groups in minute 32. Select the global last sample and hex, then press Enter on the peak. Expect timeline row 16 on page 2, pattern row 20 on page 2 and 5 / 8. Scroll both lists back to the top and repeat. Verify the endpoints show 1 / 8 and 2 / 8, preserving the same sample and bytes.

## Expected Files

Desktop document adapter and tests, API types, investigation view, styles, frontend tests and this contract.

## Risks

A global index divided by page size may target the wrong filtered page. Recreating evidence on a scope change would reset the user's reading position. Page loads can complete out of order.

## Open Questions

None.

## Review Focus

Page addressing, deduplication, keyboard focus, row visibility, unchanged global evidence, limited IPC and late results.

# FS-051: Locate the end of a multi-page sample

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0008

## Goal

Inspect the end of a long Java event directly and keep that view while moving through its pattern's active minutes.

## Context

A chained exception can span many 8 KiB source pages. Its most useful evidence may appear close to the end, followed by unrelated events. Paging through every intermediate block is costly. Rust already has the exact global sample length and the source reader's nominal page width. Return the last relative sample page with each bounded source reply and reuse the same reader and highlighting.

## In Scope

Add a desktop response field, multi-page position feedback, explicit tail navigation and targeted tests. Preserve current sample, highlight, byte coordinates and text or hex mode. Retain the reached page across FS-049/050 minute navigation.

## Out of Scope

Event parsing, new indices, additional scans, parsing causes, changing evidence selection, page size, the 200 ms sampling interval or resource budgets.

## Dependencies

FS-040 byte evidence, FS-044 retry, FS-049/050 coordinated activity and evidence navigation. Start from the verified FS-050 branch.

## Technical Constraints

Compute the zero-based final page from the last included byte relative to the sample in Rust. Page numbers fit precisely in JavaScript even for a u64 byte range at 8 KiB per page. Keep byte offsets and line counts as decimal strings. No extra byte reads or allocation proportional to event length. Use the same session-scoped source query and its existing UTF-8 boundary adjustment.

## Acceptance Criteria

- A multi-page sample offers a direct jump to the page containing its last byte. A single-page sample needs no tail action. Distinguish sample pages from preceding and following context.
- Read only the target page, with no intermediate reads. Reveal the end of the highlighted span even when long or followed by other log bytes. Repeating on that page reveals it again without a read.
- Preserve hex mode and evidence across active-minute navigation. Keep previous, next and return-to-sample actions. Switching samples starts at page zero and takes the new sample's own bounds.
- Preserve independent retry and stale-session handling. An obsolete jump cannot publish bytes or steal focus from a different selection or control.

## Test Cases

Exact page multiples, one byte past a boundary, preamble, UTF-8 across a split, invalid bytes, CRLF, no trailing newline, another event after the sample, large arithmetic without giant files, same-page repeat, delayed results and retry.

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

Exercise the Windows release build at 660 × 520 with small synthetic multi-page evidence. Verify ending bytes and highlight, a following event, scroll position, navigation across active minutes, and return to page zero. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

For a focused case use a 29,792-byte exception followed by another logger's event and two shorter occurrences of the original pattern at a later minute. In text and hex, jump directly to [24576, 32768). Verify 5,216 selected bytes and 2,976 unselected bytes. Scroll to the top and repeat. Visit both active minutes and return to the global row. Check the same highlight and inner scroll position. Return to the sample start and select the single-page last sample.

## Expected Files

Desktop document adapter and tests, API types, investigation view, styling, frontend tests and this task.

## Risks

Using the exclusive end directly lands past an exact multiple. Opening the last page alone can leave the last highlighted line outside the viewport. Following context must remain separate from the selected event.

## Open Questions

None.

## Review Focus

Off-by-one and overflow behavior, bounded reads, exact highlight, scroll and keyboard continuity, and stale responses.

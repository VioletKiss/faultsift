# FS-052: Distinguish the global sample's minute from the selected minute

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

When looking at original evidence, tell whether the selected global sample falls inside the filtered minute. Locate its own minute directly without losing the current source view.

## Context

Global first and last samples are in file order. Either sample may be outside the minute under investigation, or may have no usable timestamp. The event header can be off screen on a long stack trace. Inferring time from the first or last active minute would mislabel out-of-order input. Use the timestamp retained by the exact selected sample and the existing timeline's time axis and bucket math. Include the result with its evidence page to avoid a separate query or parsing text in the webview.

## In Scope

Expose existing bucketing logic through the core, add one optional minute destination to the evidence response, and present a clear scope cue with navigation for a timed sample.

## Out of Scope

New reads of log content, per-minute samples, timestamp inference, changes to profile or time semantics, resource budgets, paging or progress intervals.

## Dependencies

FS-049 minute destinations, FS-050 adjacent minutes and global return, FS-051 multi-page samples. Start from verified FS-051.

## Technical Constraints

Use the same core time mapping and width as aggregation and resolve both destination pages with the existing sparse lookup. Do not derive a sample time from the surrounding context bytes. Use constant-size metadata and the existing source query. Keep byte and line coordinates exact. Do not re-fetch source or activity to reflect filter changes.

## Acceptance Criteria

- Label the global sample minute and UTC or log-local axis at every source page, including on context before or after the sample. When filtered, indicate whether the sample is inside or outside the current minute.
- A valid sample offers a direct jump to its own minute using the correct timeline and pattern pages. The matching row, sample, hex mode, source page and inner scroll position survive that jump and adjacent-minute steps.
- A sample without a usable timestamp has an explicit unavailable indication, with no destination or false match even at epoch zero.
- Switching global samples, a pending or failed source query and retired replies must not leave a misleading cue. Existing retries, reset actions and ordinary paging remain intact.

## Test Cases

Reverse file order, negative and zero bucket starts, local and offset timestamps, invalid dates, minute filter mismatches, exact matches, adjacent steps, late source replies, long evidence and context pages.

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

Exercise a small out-of-order fixture in the Windows release build at 660 × 520. Verify timestamp scope, sample jumps, untimed samples and preserved evidence. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

Use a long first sample at 01:17 +01:00 and a last sample immediately before midnight UTC on the preceding day. Populate enough other minutes to put the two samples on separate timeline pages. From the hex tail, locate the first sample at 00:17 UTC, step away, then switch samples and locate the earlier date. For a different group with an invalid first timestamp and a valid last occurrence at the epoch, select minute zero and check both cues.

## Expected Files

Core timeline and tests, desktop document and tests, evidence API and view, styles, frontend tests and this task.

## Risks

Using chronological extrema or the visible page's first timestamp can falsely attribute an incident. Duplicating time bucketing risks divergence on UTC offsets and dates before the epoch.

## Open Questions

None.

## Review Focus

Sample identity, shared time semantics, clear scope, bounded reads, navigation, and asynchronous evidence replacement.

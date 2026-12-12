# FS-058: Jump directly to a segment of a long sample

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0003, 0008

## Goal

Reach a known middle segment of the selected sample without reading intervening pages.

## Context

FS-051 exposes the final nominal page of the selected event. Opening individual segments in order is expensive on long stack traces. Arbitrary file offsets could lead beyond the sample and need additional coordinate mapping. Use the known sample-relative page count and the decimal input behavior introduced by FS-047.

## In Scope

A compact one-based segment input in original-source navigation, localized validation, keyboard and focus handling, and regression tests for the existing pagers where controls are shared.

## Out of Scope

New commands, byte or line search, changing page boundaries, extra reads, caching other segments, parsing, opening performance or progress changes.

## Dependencies

Continue the verified FS-057 reader with its current-sample byte markers, FS-056 navigation and FS-055 regression checks.

## Technical Constraints

Keep the existing source_page request and zero-based sample-relative page. A u64 file has at most 2^51 nominal 8192-byte pages, safely representable as JavaScript integers. Do not allocate per page. File byte offsets remain decimal strings. Avoid any dependency or permission change.

## Acceptance Criteria

- Show a direct jump only for a multi-segment sample. Present one-based numbers, the total and the current position. The field starts empty when reading context before or after the sample. Never present context as a sample segment.
- Accept only decimal integers from 1 through the segment count by Enter or button. Reject leading zeroes and malformed input with an accessible local range error. Escape restores the current position. Editing, invalid submissions and submitting the current segment issue no requests and preserve the reader.
- Read only the requested segment, keeping first or last sample, group, selected minute and text or hex mode. Reveal the top of the destination and focus the reader unless the user moved on. Clear previous markers during a read and handle retry, obsolete replies and switching samples.
- Preserve timeline and pattern paging, arrows, return, tail and class navigation. Keep the compact desktop usable without horizontal overflow.

## Test Cases

Single segment, both samples, negative and trailing context, invalid input and Escape, large page numbers, stale responses, retry and deliberate focus changes. Check direct access to a middle segment containing invalid UTF-8.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

At 660 × 520 exercise native keyboard and button jumps on a small synthetic multi-page event, check invalid input, escape, focus, context and exact bytes in both views. Repeat the standard desktop navigation check. Require independent review and Windows, Ubuntu and frontend CI for this push.

The Windows release passed 14 checks with the [FS-057 binary fixture](FS-057-invalid-utf8-evidence.md). From preceding context, Enter reached segment 3 of 5. After locating E2 in hex, invalid segment 6, Escape and resubmission of segment 3 preserved the same reader and scroll position. Button and keyboard jumps reached segments 5, 3, 2 and 4. The short last sample hid the new control. The same build passed 15 standard navigation checks and 11 timeline and pattern paging checks at each of 660 × 520 and 691 × 650.

## Expected Files

Desktop reader and paging controls, styles, frontend tests and this contract.

## Risks

The last sample can have a different length and distinct coordinates. An out-of-sample page is not a valid initial value. A delayed response must never redirect a user who moved elsewhere.

## Open Questions

None.

## Review Focus

Bounded IPC, exact target, current-sample integrity, keyboard usability, pending focus and existing paging behavior.

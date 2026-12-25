# FS-127: Focus the selected minute on direct jumps from the reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Land on the actual selected minute after using a reader activity or sample-time action, so keyboard users can see the focus indicator and go directly to the scoped pattern.

## Context

FS-126 observed a focused timeline heading 136 px above a 691×520 window after revealing a last row. Long activity hints can also shift the selected minute below the window. The panel header and row may span more than one viewport. Reserving space for all controls would reduce the list to a few rows. The existing list already supports keyboard entry at the current selection and guards held Enter.

## In Scope

Reader actions for the pattern's earliest, peak and latest active minute and the current sample's own minute. Use the timeline heading while a cross-page target is loading, then focus and reveal the selected row on successful arrival if the heading still has focus. Preserve local row navigation and activation semantics.

## Out of Scope

Changing minute lookup, global timeline peaks, adjacent-minute control focus, paging and retry policy, reader content, keyboard shortcuts, analysis, dependencies and large-file tests.

## Dependencies

Verified FS-126, FS-049 activity jumps, FS-052 sample minutes, FS-063 result rows, FS-077 scope links and FS-123 comparisons.

## Technical Constraints

Rely on the current position, mounted refs and the existing request lifecycle. No delayed timers, new listeners on the window, extra calls, retained rows or changed page sizes. Do not shift focus from another control when responses settle.

## Acceptance Criteria

- From a reader activity or sample action focus and reveal the exact selected minute inside its list and the window. Keep its focus indicator visible in short windows with multiple peak controls and wrapping neighbor hints. Include ready, repeated and cross-page jumps.
- Keep the timeline heading as the pending destination. Superseded or failed reads must not send focus to a different row. Preserve the user's new focus after leaving during a pending read.
- A held Enter must not toggle the scope or trigger more queries as focus transfers. Right from the selected minute must reach the scoped list and Left must return without clearing the evidence.
- Retain the same pattern, current sample, source scroll, view and byte marker. Keep neighbor steps and other independent navigation behaviors intact.

## Test Cases

Last row of a full timeline page, repeated destination, delayed or out-of-order reads, moving away, keyboard autorepeat, returning from the scoped pattern and both response orders with wrapping neighbor controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs127-nav-2
git diff --check
```

Exercise the preceding and updated Windows builds on small synthetic files at 660×520, 691×520 and 691×650. Inspect actual focus rings, selected row and text geometry, held keys, scoped navigation, reader evidence and requests. Repeat the FS-126 step checks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed with 206 frontend tests, 39 driver tests and 106 Windows navigation checks. Three focused cases failed on the preceding implementation. Twelve targeted cases passed on the final version.

The 6,784-byte FS-126 fixture exercised 13 direct jumps plus one deliberate change of focus per window. On the preceding release build, all 39 direct jumps stayed on the heading, with 22 clipped rings and eight clipped minute rows. The final build focused the exact row in all 39, including 15 held Enter checks and 15 Right/Left round trips. All 26 jumps at two-column widths also kept the corresponding pattern in view. Centering the destination had hidden that context during development, so the final behavior scrolls only as far as needed and checks for hint wrapping after arrival.

A second series moved focus to the reader during a pending page. At 691×650 the old layout displaced the focused sample button by 322 px. Holding the timeline panel height during this read kept that button stationary at all three sizes. Both series preserved the 29 calls per window, byte 1955, original hex content and 97 px inner scroll. A separate run injected maximum unsigned 64-bit neighbor counts and passed the same 39 jumps. Regression checks also passed for 33 FS-126 steps, both response orders after scrolling away and 60 paging checkpoints.

## Expected Files

Desktop investigation, focused frontend tests and this task.

## Risks

Changing another lookup's destination, focusing a retired result, moving a reader who has left, implicit activation or a reveal undone by a later response.

## Open Questions

None.

## Review Focus

Who owns focus, effect order, keyboard activation, row and control geometry, unchanged evidence and bounded work.

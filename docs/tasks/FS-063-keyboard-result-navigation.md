# FS-063: Navigate timeline and pattern rows with the keyboard

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0008

## Goal

Reach a minute or pattern from the keyboard without tabbing through every result or repeatedly reloading the evidence.

## Context

One page can have sixteen minute buttons and twenty pattern buttons. Making each a Tab stop slows access to the reader. Automatically selecting while moving focus would add queries and could discard evidence. Use one entry point per populated list, keeping native buttons and explicit activation.

## In Scope

Local keyboard focus and semantics in the two result lists, native activation, selection-aware return, compact visibility and regression checks.

## Out of Scope

Global keyboard shortcuts, automatically changing pages, replacing the existing pagers, selection on focus, source-reader shortcuts, backend or dependency changes.

## Dependencies

Continue FS-062. Preserve peaks, scoped patterns, frequent-pattern jumps, time location, original samples and source controls.

## Technical Constraints

Use only current page buttons, no new fetches and no application-wide event handlers. Keep native Enter, Space, pointer selection and Tab behavior. Ignore modified shortcuts and composition.

## Acceptance Criteria

- Each nonempty list is a named vertical group of buttons with one Tab stop. Return to the selected row when present, otherwise the first. Empty lists offer no row stop.
- Up and Down move keyboard focus by one within that page. Home and End reach first and last. Stop at boundaries. Keep the focused item visible inside the list and window without focusing or activating a different item.
- Browsing alone leaves selection, evidence, timeline and page requests intact. Explicit activation uses the existing native button action. Tab and Shift+Tab leave the list in one step even after moving focus away from a selected item.
- Recalculate the entry point for changed scope, pages, session and programmatically selected rows. Keep focus behavior of the minute locator, highest-frequency jump and evidence controls. Do not intercept text field edits or native reader scrolling.

## Test Cases

No rows, mixed lists, selected and unselected states, key boundaries, inactive shortcuts, focus vs activation, leaving and returning, direct jumps, page replacement and evidence retention.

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

Use small synthetic logs with the Windows release, actual keyboard events and compact single- and two-column windows. Check focus, visibility, Tab traversal, activation and retained evidence. Repeat standard navigation and time location. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

Using the FS-060 fixture (108 events across 48 occupied minutes), Windows passed 49 keyboard checks each at 660 × 520 and 691 × 650. Tab and Shift+Tab left both lists in one step and re-entered on the selected button. Arrow keys, Home and End kept the evidence node and highlighted bytes intact. Enter and Space activated rows. The same build passed 15 standard navigation checks, 20 time-location checks and 15 scoped pattern checks.

## Expected Files

Desktop result lists and tests, keyboard helper, task documentation.

## Risks

When the selected row is not focused it can become an unintended second tab stop. A removed page can leave a stale focused index. Scrolling must work in the nested list and in the window.

## Open Questions

None.

## Review Focus

Accessible roles, predictable native input, active focus distinct from selected evidence, bounded DOM and no extra reads.

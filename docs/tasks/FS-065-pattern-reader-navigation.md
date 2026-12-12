# FS-065: Navigate directly between a pattern and the evidence reader

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0008

## Goal

Reach the original evidence from a pattern in a compact window, then continue comparing patterns without losing the active row or current source view.

## Context

The reader can sit below the window. Scrolling on every selection would interrupt list browsing. Waiting for the source response to move focus could steal it after another action. Make the jump explicit, targeting the stable reader heading immediately, with a way back.

## In Scope

Pattern-only double-click and Ctrl+Enter, an accessible action to view the selection, an action in the reader to return to it, focus, visibility and tests.

## Out of Scope

Global shortcuts, history or new navigation state across sessions, extra IPC, new permissions, changing selection semantics of ordinary activation, new dependencies or backend changes.

## Dependencies

Continue FS-064. Keep FS-063 keyboard traversal, minute and highest-frequency navigation, first and last samples, timestamps, byte evidence, hex mode and source paging.

## Technical Constraints

Keep normal click, Space and Enter selection in place. Use the existing page and selected group. No raw evidence copies, retries triggered by focus, or dependencies on a future file response to complete the explicit jump.

## Acceptance Criteria

- Double-clicking or pressing Ctrl+Enter on a pattern selects that row and focuses the visible reader heading, including when the source is still loading or fails. A visible action also reaches the current selection and communicates the shortcut. No jump without a pattern.
- Tab, arrow, Home and End behavior remains local. Keep shortcuts off timeline rows, text inputs and the reader. Avoid duplicate actions from keyboard repeat or composition.
- Returning focuses and reveals the selected pattern in both the list and window. If its page is unavailable, focus the patterns heading so loading and retry remain accessible. A late response cannot redirect focus after returning.
- Jumping to and from the same selection retains first or last, hex, page, highlighted bytes and inner scroll. A different selection starts at its own first sample. No extra source or activity query for focus alone.
- Changing pages, scope or session leaves no stale navigation target. The controls work at compact widths without horizontal overflow.

## Test Cases

Normal selection, fresh and same-group jumps, loading and retry, switching rows and sessions, absent pattern pages, scope changes, late replies, keyboard and pointer use, narrow windows and nested scroll.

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

Exercise both directions and preserved evidence with small fixtures, Windows release and actual keyboard events at single- and two-column widths. Repeat standard navigation and keyboard traversal. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The Windows release passed 24 checks each at 660 × 520 and 691 × 650. A 25,219-byte fixture had 23 patterns in 24 events. After scrolling the selected row out of the list, returning revealed it. Re-entering preserved the second segment of the last sample in hex, its highlighted bytes, source element and internal scroll. The same build passed 49 keyboard traversal checks and 15 standard navigation checks.

Initial review found a first-click layout shift. In a 660 × 1100 window with no document scroll, filter to a minute that contains one pattern. Click the center of that pattern and check the hit target 160 ms later at the same coordinates before clicking again. Inserting the adjacent-minute controls had moved the pattern below the pointer. The single-column layout now reserves their space with a hint before selection. The fixed build passed this variant (24 checks per window) at 660 × 520, 660 × 1100 and 691 × 650 plus 22 timestamp checks.

## Expected Files

Desktop investigation, styles, frontend tests and task spec.

## Risks

Automatic delayed focus, double reads, stale refs and scrolling a nested list without bringing the panel into view.

## Open Questions

None.

## Review Focus

Explicit actions, accessible focus, selection semantics, no extra I/O, retention and stale responses.

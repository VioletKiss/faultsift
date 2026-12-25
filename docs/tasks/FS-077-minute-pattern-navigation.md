# FS-077: Navigate between a selected minute and its patterns

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Move between the selected timeline minute and its filtered patterns in either direction, even when the two lists cannot fit in the window together.

## Context

FS-063 made both lists keyboard browsable. FS-065 links a pattern to its source. Moving from a selected minute to the filtered list can still take many Tab stops or scrolling. Automatically advancing on selection would interrupt comparisons and could send focus to a late result. Offer explicit local actions on the current scope.

## In Scope

Scoped panel links, local horizontal arrows on result buttons, focus and scroll behavior, and focused tests.

## Out of Scope

Changing selection on focus, new filters, global shortcuts, pointer double-click changes, new reads, background work, dependencies or permissions.

## Dependencies

Continue FS-076. Preserve FS-049 and FS-050 coordinated navigation, FS-061 highest-frequency jumps, FS-063 list traversal, FS-065 evidence entry and FS-076 paging.

## Technical Constraints

Use mounted results and the current scope only. Do not store old rows or defer a focus request until a read resolves. Do not modify commands, evidence, selection or scroll inside the reader.

## Acceptance Criteria

- With a minute selected, offer visible actions in both panels. From the selected minute, Right or the forward action reveals and focuses the selected pattern, or the first pattern on the current page if none is selected. From any scoped pattern, Left or the return action reveals and focuses the selected minute. Neither action activates a result.
- When a destination list is empty, loading or failed, focus its stable return action. A later reply must not take focus back. Keep retry and empty information available. Remove the links and shortcuts in the whole-file view. When clearing scope, move focus from the disappearing reset button to the timeline heading only if that button owns focus.
- Advertise the local keys. Leave modified keys, composition, repeats, text editing, ordinary row activation, page controls and the pattern-to-reader shortcut intact. Right on an unselected minute must not choose it or jump to an unrelated result.
- Preserve the selected minute, page, pattern, sample, source scroll and display mode. Make no request solely for focus. Keep both lists and their controls usable at compact widths.

## Test Cases

Whole-file view, zero and nonzero minute, keyboard and pointer, modifiers and held keys, first and selected patterns, multiple pages, empty and delayed results, retry, scope changes, nested scrolling and retained evidence.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs077-nav-1
git diff --check
```

On Windows, use a small local fixture with multiple pattern pages at 660 × 520 and 691 × 650. Check horizontal arrows, panel actions, retained selection and evidence, nested row visibility and no horizontal overflow. Repeat the existing result paging and source navigation checks. Use new output directories for repeats. Require independent review and Windows, Ubuntu and frontend CI for the exact pushed commit.

The final Windows build passed 47 checks per window using 96 events with 48 patterns in the last minute of timeline page two. The tests scrolled the destination out of its list before navigating and verified the last sample in hex on two pattern pages. Clearing the scope via the focused header button returned focus to the timeline heading. The same build passed 30 paging checks per window and 25 standard navigation checks. All 87 frontend tests and 10 navigation driver tests passed.

Initial review identified that holding Enter on the forward action could select the first pattern when the repeat reached the newly focused row. Windows reproduced the unexpected source read. To verify the fix, press Enter on each link, send a repeated Enter keydown at the destination before releasing, and check the selection and evidence. Both directions passed with no selected pattern and with a last sample on each of two pattern pages. Frontend tests also cover repeats on the fallback controls and a fresh Enter on each destination.

## Expected Files

Desktop investigation view, list keyboard behavior, styles, frontend tests and this task.

## Risks

Focusing a stale or hidden row, accidental activation, a shortcut capturing text input, changing tab order within a list and interference with outstanding jumps.

## Open Questions

None.

## Review Focus

Explicit focus ownership, mounting and scope transitions, shortcut isolation, current-page identity and bounded reads.

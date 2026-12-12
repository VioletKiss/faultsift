# FS-047: Jump directly to a timeline or pattern page

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop follow-up
- Related ADRs: 0007, 0008

## Goal

Reach a known page in a large result without repeatedly advancing one page at a time.

## Context

At the desktop capacity limit a timeline can span 6,250 pages. FS-046 locates severity peaks but cannot address an arbitrary page. Rendering a link per page would defeat bounded rendering. Use a fixed-size page field based on the known result count.

## In Scope

Timeline and pattern pager controls, local validation, keyboard operation and tests in the existing desktop.

## Out of Scope

Backend or IPC changes, data scans, source-byte navigation, new keyboard shortcuts outside the field, changing page size, sorting or severity selection rules.

## Dependencies

FS-040 pagination, FS-044 recovery and FS-046 timeline navigation.

## Technical Constraints

Use the current session, scope, count and zero-based page API. Do not cache off-page rows or issue requests while editing. Preserve previous and next controls. Keep a single page of results per panel.

## Acceptance Criteria

- Show the current one-based page and total pages with a direct jump only if multiple pages exist. Accept a positive decimal integer within range by Enter or the jump button. Escape restores the current page. Invalid input has a localized, accessible range error and cannot navigate.
- Going to the current page keeps scope, selected source and existing requests intact. A new page makes one direct target query in that panel with the same cleanup as its arrow controls. Pattern paging retains the bucket. Changing timeline pages clears scope and old evidence. Switching scope, session or timeline page resets obsolete drafts and errors.
- Preserve explicit retry for the requested page and ignore obsolete replies. Ensure a sensible keyboard focus after a jump and no horizontal overflow at 660 px.

## Test Cases

Single and empty pages, multi-page scopes, the last partial page, malformed and out-of-range values, Escape, unchanged page with evidence, peak interaction, transient failure and replacement.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Use the native Windows picker and a small synthetic file spanning at least three pages in both panels. Exercise invalid input, keyboard navigation, both last pages, scope clearing and a peak jump at 660 px. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

Windows verification used 107 synthetic Spring Boot Modern events across 48 minutes and 48 loggers. At 660 × 520, page 4 was rejected on a three-page timeline. Escape restored page 1. The button and Enter reached the last page in each panel, with focus on the corresponding heading. Repeating the pattern jump preserved the source. Jumping between timeline pages cleared the filter, while jumping to page 3 of patterns within minute 31 kept the scope. Both peak jumps revealed their selected row.

## Expected Files

Investigation pager, desktop styles and tests and this task.

## Risks

Form submission must not navigate the WebView. An invalid draft must never silently select a truncated prefix or clear evidence.

## Open Questions

None.

## Review Focus

Displayed page versus API offsets, stale drafts, request count, accessibility, scope and cancellation isolation.

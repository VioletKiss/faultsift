# FS-076: Keep keyboard position when paging through investigation results

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Use consecutive keyboard activations to read successive timeline or pattern pages without losing the active panel.

## Context

FS-047 preserves a panel heading when jumping to a specific page. Previous and Next disappear on each read, taking focus with them. Always focusing a new pager would interrupt a user who moved away. Moving to the opposite direction at a boundary could reverse a held Enter key. Keep native disabled buttons and use the displayed range as a safe stopping point.

## In Scope

Timeline and pattern arrow controls, their loading, retry and end states, visible focus, and focused tests.

## Out of Scope

New shortcuts, changed page sizes, caching, automatic retries, scanning, IPC, permissions or dependency changes.

## Dependencies

Continue verified FS-075. Preserve FS-044 explicit retries, FS-047 jumps, FS-061 highest-frequency navigation and FS-063 list navigation.

## Technical Constraints

Use only the existing page and request identity. Keep the same cleanup of selections and scope. Do not keep old rows on screen, add reads, use a timer or register a global key handler.

## Acceptance Criteria

- Pressing Previous or Next puts focus on the panel heading during the read. If focus stays there, reveal and focus the same direction on success. At a boundary focus the range, with no added Tab stop. Enter there must not go backwards or make another request.
- A temporary failure on that path offers the visible, focused retry action. A manual retry of the same page can recover the direction after repeated failures. Do not steal focus on a delayed success or failure. Discard obsolete turns on scope, page or session changes.
- Preserve direct page jumps, highest-frequency jumps, ordinary selection cleanup and native disabled states. Do not introduce horizontal overflow at the small desktop size.

## Test Cases

Both panels, consecutive forward and backward turns, partial final pages, first and last boundaries, slow responses, repeated failures and manual retry, changed focus and scope, existing jumps and list navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs076-nav-1
git diff --check
```

Use a fresh output directory on a repeat. On Windows, open a small synthetic log covering at least three pages in both panels. Check the original behavior and keyboard navigation through both ends at 660 × 520 and 691 × 650. Verify the focused element is in view and repeating Enter at the edge has no effect. Require independent review and Windows, Ubuntu and frontend CI for the exact pushed commit.

The 11,230-byte fixture contained 96 events, 48 occupied minutes and 48 patterns, all represented in the first minute. In each window FS-075 lost focus to the document body on all 16 arrow turns. The first fix still let a returning timeline push a newly focused pattern input below the viewport at 660 px. Holding the panel height while loading fixed that case. The final Windows build passed 30 checks per window including focus transfers, repeated Enter, Space, direct jumps and scoped paging, plus 25 standard navigation checks. The frontend suite passed 82 tests and the navigation driver passed 10 tests.

## Expected Files

Desktop investigation, focus styling, frontend tests and this task.

## Risks

Late focus changes, key repetition at a boundary, stale page identity, layout shifts and unintended extra requests.

## Open Questions

None.

## Review Focus

Focus ownership, bounded request counts, native keyboard behavior and interaction with existing scoped and direct navigation.

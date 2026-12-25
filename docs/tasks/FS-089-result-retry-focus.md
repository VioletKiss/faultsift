# FS-089: Restore keyboard position after result list retries

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Resume investigating the current timeline or pattern list after a manual retry without losing keyboard position or opening evidence accidentally.

## Context

Arrow paging records a direction and source reads have their own retry focus. A failed initial, scoped or direct list read can remove the focused retry button with no destination. A fallback to the heading alone would still require navigating the panel controls. Reuse the roving entry of the restored list and the existing page identity. An Enter repeat can reach the newly focused row before keyup.

## In Scope

Manual retries in the timeline and pattern lists, repeated failure and focus transitions to restored data. Guard unmodified Enter repeats on the destination rows. Exercise a real temporary pattern preview failure on a small synthetic file.

## Out of Scope

Retry policy, new keyboard shortcuts, new controls, automatic reads, activity and neighbor commands, source navigation, analysis, backend, permissions, dependencies and log changes.

## Dependencies

Continue FS-088. Preserve FS-044 error classification, FS-061 frequent jumps, FS-063 roving focus, FS-076 arrow paging, FS-077 scope links and FS-082 explicit retries.

## Technical Constraints

Use current page, scope, session and request identity. No timer, global handler, caching or extra request. Keep the existing visible footer range as the empty fallback and preserve the accessible panel headings.

## Acceptance Criteria

- Keep focus on the corresponding panel heading during an explicit retry. On success reveal and focus the selected row, otherwise the first row or the range for an empty result. Do not implicitly select it. On a further retryable failure restore the new retry control.
- Keep the dedicated paging direction and highest-frequency destinations. When users move elsewhere, switch scope, or replace the session, late completions must not take focus back or overwrite the new selection.
- Enter auto-repeat after a retry must not toggle a minute or open a pattern. Preserve deliberate activation, ordinary list and page navigation, current minute, selected evidence and exact request count. No focus effects on ordinary initial loads.
- Keep the recovered target visible at both compact desktop widths without additional tab stops.

## Test Cases

First load, direct page, filtered and global results, selected row beyond the first, empty, repeated temporary failure, delayed success and error, changed scope and session, retained evidence, arrow and most frequent targets, held Enter and fresh activation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs089-nav-1
git diff --check
```

Compare the old and new Windows builds with an isolated small synthetic log and a temporary read lock on a pattern preview byte. Exercise repeat failure, unlock, recovery, a held key and deliberate activation at 660 × 520 and 691 × 650. Verify unchanged fixture bytes. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

Both Windows sizes reproduced focus falling to the document body in the previous build on repeated failure and on recovery. The fixture used 16 patterns and 1,840 bytes with a temporary lock on byte 99 of the synthetic log. After the fix, each window passed 12 checks. The retry stayed focused after another failure. Unlocking and retrying put focus on the first scoped pattern or the previously selected sixteenth global pattern. A repeated Enter caused no second activation. A fresh Enter opened the correct sample. The existing source and file bytes were unchanged on return to the global list.

The same executable passed 37 standard navigation checks. All 118 frontend tests and 15 driver tests passed.

## Expected Files

Desktop investigation, associated list or keyboard handling if needed, frontend tests and this task.

## Risks

Stealing focus from another panel, repeated Enter silently changing selection, losing a pending highest-frequency jump and copying a stale position into a later request.

## Open Questions

None.

## Review Focus

Manual activation, repeated failure, late response ownership, keyboard behavior and bounded reads.

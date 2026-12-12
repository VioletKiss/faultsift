# FS-074: Keep keyboard focus through the desktop file lifecycle

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0008

## Goal

Let a keyboard user find cancellation, continue the same investigation after dismissing a picker, and start reading a newly opened file without having to rediscover the active control.

## Context

Native disabled buttons and removed controls can leave focus on the document body. Ctrl+O can start deep in the reader with the progress banner above the viewport. Focusing a fixed toolbar control on every render would lose context and interrupt the user's later navigation. Transfer focus at the existing operation and document boundaries and avoid timers or new reads.

## In Scope

Desktop focus handling for open, cancellation, replacement and close, keyboard-visible focus and tests.

## Out of Scope

New shortcuts, automatic cancellation or reopening, changes to the native picker, polling interval, commands, session identity, document reads, dependencies and permissions.

## Dependencies

Continue verified FS-073. Preserve FS-042 progress and cancellation, FS-044 error behavior and the current evidence and navigation controls.

## Technical Constraints

Do not retain obsolete investigation elements beyond the operation. Keep the registered request and open_log result authoritative. Ignore late cancellation results for retired requests. Preserve native disabled controls and the existing error dismissal targets.

## Acceptance Criteria

- Make the cancel button visible and keyboard reachable when an open registers, including from Ctrl+O in the reader. Avoid taking focus from another investigation control the user deliberately moved to. Keep the disabled stopping state and allow keyboard retry on cancellation failure.
- After picker dismissal or completed cancellation, resume the originating button or shortcut control when available. Fall back to the enabled open button if the origin disappeared or cannot be focused. Do not override later user focus in the retained investigation.
- Successful open or replacement focuses the new filename heading or empty-file heading. Closing returns focus to the landing open button. Keep the existing focus on error dismissal and retry buttons. Do not introduce a new Tab stop for headings.
- Progress updates, late responses, changes to format and ordinary page loads must not repeatedly move focus. Do not lose selected evidence, scope, sample or reader scroll on cancellation.

## Test Cases

Landing open, shortcut from the source reader, picker dismissal, long-lived registration, progress, cancellation retry, late replies, changed focus, detached origin, empty file recovery, successful replacement, close and failure.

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

Use small Windows fixtures with the native picker at a compact width. Check focus on open, dismissal and close and run the standard navigation and recovery scenarios. Use deferred responses for transient and late states. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

At 660 × 520 the FS-073 release executable left the Cancel control offscreen after Ctrl+O from the reader. Dismissing the picker from the toolbar or empty-file recovery left focus on the body. The updated Windows build passed 13 checks each at 660 × 520 and 691 × 650. The picker flow revealed Cancel and returned to the same last-sample hex reader with its 277-pixel internal scroll position intact. The same executable passed 25 standard navigation checks, eight recovery checks and four format fixtures.

## Expected Files

Desktop app shell, progress, investigation view, styles, frontend tests and this spec.

## Risks

Stealing keyboard focus on a late operation, restoring a retired source, leaving a disabled control focused or breaking the existing error recovery workflow.

## Open Questions

None.

## Review Focus

Focus ownership, operation ordering, stale replies, disclosure and reader continuity, native keyboard behavior and resource lifetime.

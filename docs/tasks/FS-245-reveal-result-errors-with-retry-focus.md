# FS-245: Reveal result errors with retry focus

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let investigators read the reason for a result failure when the desktop moves focus to Retry.

## Context

In a 691 × 520 Windows window with replacement progress visible, eight timeline and pattern page failures left the button visible but clipped the alert above the usable viewport. The source panel already handles the same layout with wrapped reasons and oversized messages.

## In Scope

Share the source retry reveal with the other LoadState retry transfers. Cover paged lists, locating a failed minute again and activity reads with focus inside their panel.

## Out of Scope

New focus transfers, different retry targets or wording, changes to waiting, paging, normal selection, backend requests, dependency changes, large log scans and release work.

## Dependencies

Verified FS-244 and the current result paging, minute location and activity retry behavior.

## Technical Constraints

Only reveal the alert containing the focused Retry. Use nearest alignment if it fits below any sticky header and center the button otherwise. Preserve each caller's fallback when there is no retry button. Use no new state, timer, listener, IPC or dependency. Keep 200 ms progress sampling.

## Acceptance Criteria

- When an existing transfer focuses Retry, show the fitting alert and action together, including a wrapped reason on repeated failure. Leave the button focused and reachable if the alert exceeds the available space.
- Re-entering an already failed selected minute reveals its retry alert without re-reading. Preserve the existing panel or heading fallback for terminal errors.
- Preserve pending keyboard and pointer feedback, the request sequence, the destination after success and the source panel behavior. Do not scroll on stale failures or take focus from other panels.

## Test Cases

Exercise both paged lists, repeated failure, a second location of the failed minute and activity retry, including the selective focus checks and sticky inset. Retain oversized source coverage.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs245-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs245-recovery-1
git diff --check
```

Compare the FS-244 and candidate Windows executables on a synthetic 49-minute Spring fixture. Measure alert, title, reason and button bounds and hit tests after previous and next page failures and retries, with and without replacement progress. Check exact requests, recovered page ranges, fixture hashes and exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Eight of 19 focused cases failed against FS-244 and all 19 passed after the change. All verification commands passed with 540 frontend tests, 116 portable checks, 203 Windows observations identical to FS-244 and eight recovery checks. All seven navigation fixture hashes and 14 exclusive locks matched.

Nine Windows pairs compared FS-244 (0542b1ae) and FS-245 (58a4c201) on a 27,939-byte Spring fixture. At widths 660, 691 and 960 and height 520, seven keyboard or pointer runs per build covered both list directions, a normal and a wrapped failure, then a successful retry. Two other runs per build covered activity and neighbor retries at 660 with replacement progress and 960 without. Clipping fell from 28 of 56 to zero for list alerts and from four of four to zero for fitting activity and neighbor alerts. All 60 fitting titles, reasons and actions were fully visible and hit-tested. Four oversized messages left the focused button centered in the usable area. Page requests, recovered ranges, first rows and focus targets matched. All 18 fixture hashes and exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests and this task.

## Risks

Revealing an unrelated error, disturbing a held key, taking focus after a late response or losing a terminal error fallback.

## Open Questions

None.

## Review Focus

Focus ownership, fit and fallback behavior, unchanged reads and successful recovery.

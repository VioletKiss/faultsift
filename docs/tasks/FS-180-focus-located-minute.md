# FS-180: Focus the minute reached through the time locator

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Continue from an exact time lookup or an explicit gap choice to the matching pattern list with the existing Right arrow.

## Context

On FS-179 the locator selects and scrolls to the minute, but leaves the keyboard on the timeline heading. In a 691 × 520 window the heading can sit entirely above the visible area. The selected row already supports scoped navigation and guarded activation.

## In Scope

- Focus and reveal the selected minute on successful manual lookup, including an explicit neighbor of a missing minute and a repeated lookup of the active minute.
- Keep the heading as the pending destination on a different page. Use the existing retry control if that read temporarily fails. Respect later focus changes.

## Out of Scope

Changing the minute parser, lookup commands, reader jumps, peak controls, neighbor steps, ordinary paging, pointer selection, shortcuts, request limits or release work.

## Dependencies

FS-062, FS-077, FS-082, FS-089, FS-127, FS-137 and FS-178. No dependency changes.

## Technical Constraints

Reuse bounded lookup coordinates, selection and existing page focus handling. No timer, extra page read, new listener on the window or implicit choice for gaps.

## Acceptance Criteria

- Exact hits and explicit previous or next choices reach the correct focused row, including a non-first row. Plain Right and Left reach the scoped patterns and return. Repeated Enter does not toggle the scope.
- Locating the same minute preserves sample, reader state and evidence without extra page requests. A new minute uses existing selection semantics.
- A pending cross-page read keeps a visible heading as an interim focus target. While focus remains there a temporary failure leads to retry and successful retry to the selected row. Obsolete results cannot take focus from another control.
- Preserve local drafts, missing-minute feedback, existing lookup retries, direct reader jumps, paging and pointer behavior.

## Test Cases

Check same-page and cross-page matches, gap options, repeated destination, temporary failure, delayed completion after leaving, a retained evidence page and request counts. Update the prior heading checks to assert focus on the destination after success.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs180-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs180-recovery-1
git diff --check
```

Compare FS-179 and the rebuilt app in Windows WebView2 at 660 × 520, 691 × 520 and 691 × 650 with the FS-127 three-page synthetic input. Verify focus and geometry, held Enter, scope navigation, retained evidence, delayed reads and IPC counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed. The preceding app failed three focused tests for exact selection, a gap choice and retry. Seventeen targeted tests passed after the fix, along with 384 frontend tests and 88 portable navigation tests overall. Windows navigation matched all 163 FS-179 checks and the four formats passed eight recovery checks.

The FS-127 Spring Modern input has 6,784 bytes and three pages of 16 occupied minutes. Locate 1970-01-01 00:15, select orders.Dispatch and its last sample in hex, repeat the lookup and choose the previous neighbor of 00:16. Locate 9999-12-31 23:59 and then choose the next neighbor of 6022-06-14 10:29. In three window sizes all 15 baseline actions left focus on the heading and Right could not reach the patterns. At 691 × 520 the heading's top was as much as 108 pixels above the viewport.

The rebuilt app passed 22 state checks per size. All 15 destinations and their Right and Left transitions were focused and visible. Repeated Enter preserved scope. Selecting the same minute twice more issued only two lookups and retained the original pane and marked sample in hex. A delayed page left the user's new focus on the scope control. Six further runs at 660 and 691 pixels wide covered a temporary page failure with manual retry, leaving and refocusing the heading, and scrolling the heading outside the viewport before the reply. Only an uninterrupted request moved focus on arrival. All 14 probe inputs including baseline runs retained their hashes and allowed exclusive locking after exit.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

The heading and last row can be farther apart than the window height. Collapsing feedback can shift a focused row. The reader and peak controls already have independent focus behavior.

## Open Questions

None.

## Review Focus

Check focused row identity, interim focus, delayed scope changes, gap dismissal, entry at a non-first row, exact requests and repeat protection.

# FS-244: Reveal source errors with retry focus

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let investigators read the complete failure reason when moving keyboard focus to Retry in the source panel.

## Context

FS-243 exposed an edge at 660 × 520. After 跳到重试 the button is visible but the source alert extends to y=541. Revealing only the button can clip the text or its focus ring. Fixed padding cannot account for wrapping and the space occupied by a replacement banner.

## In Scope

Use the existing source retry focus transfer to reveal the alert and action together. Cover the heading shortcut, an owned failed jump and repeated manual failure.

## Out of Scope

Changing which requests are retried or who gets focus, ordinary paging or sample selection, other panels, error wording, introducing controls or listeners, backend changes, dependencies, large logs and release work.

## Dependencies

FS-075 retry ownership, FS-114 reader shortcut, FS-117 re-entry, FS-219 pager feedback and verified FS-243.

## Technical Constraints

Work only during an existing focus transfer. Prefer nearest scrolling on the containing alert when it fits the usable viewport. Preserve the button as focus target and fallback for an oversized or absent alert. Use the existing sticky inset and native scrolling. No new command, timer, scroll listener, cached DOM or React state. Keep the 200 ms open interval.

## Acceptance Criteria

- After activating 跳到重试, show the retry action and the complete source failure when it fits. Keep the button focused. No read until an explicit retry.
- A failed direct jump or manual retry that still owns focus uses the same reveal. Support wrapped messages and a replacement banner. A too-tall alert must leave Retry reachable.
- Do not move focus or scroll on an obsolete result, ordinary page failure or after leaving and returning to the heading. Preserve held Enter handling, mode, selection, exact request and restored byte target.

## Test Cases

Short and wrapped errors at the viewport edge, oversized content, shortcut transfer, repeated failure, pending focus changes, successful retry and stale results.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs244-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs244-recovery-1
git diff --check
```

Compare the FS-243 and candidate executables with the FS-243 Spring fixture. Check real Windows focus, viewport and hit tests on the alert, reason and button in compact and split windows with and without a replacement. Verify exact calls, recovered bytes, hashes, exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Two focused tests failed before the change. Eight related cases passed afterwards, including the exact fit and one pixel over with an 80 px inset. All commands passed with 540 frontend tests, 116 portable checks, 203 unchanged Windows observations and eight recovery checks. The seven navigation hashes matched with 14 exclusive locks.

Five pairs of Windows runs compared FS-243 (00470c42) with FS-244 (0542b1ae) using a 49,320-byte synthetic Spring log. The 660 and 691 px windows ran with and without replacement feedback. A 960 px window also ran with replacement feedback. All were 520 px high. Before the change 15 of 20 transfers clipped a fitting failure panel. Afterwards all 20 alerts, titles, reasons and buttons were fully visible and hit-tested. The 660 px wrapped reason moved from y=463–568 to y=400–505. Five oversized alerts kept Retry and its focus ring within the usable area. Leaving and returning to the heading prevented late scroll or focus movement. All runs used three page-zero queries and four queries for byte 10001, recovering the exact text and hexadecimal pages. The ten fixture hashes and exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests and this task.

## Risks

Scrolling the wrong error panel, hiding a control behind the sticky banner, moving a user who left the heading, or causing a second request.

## Open Questions

None.

## Review Focus

Source-only transfers, complete notice visibility, oversized fallback, late focus and unchanged query identity.

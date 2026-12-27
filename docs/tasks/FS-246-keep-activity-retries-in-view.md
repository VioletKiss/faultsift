# FS-246: Keep activity retries in view

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the focused local reading feedback visible when an investigator retries a pattern activity or adjacent minute lookup.

## Context

FS-245 centers Retry when a failure is taller than the window. On a retry at 660 × 520 with progress visible, the adjacent minute status then ended 40 pixels above the window. The region was revealed using the outgoing alert's size. The replacement can shrink to one line or expand to several controls. Neither the old bounds nor a fixed offset describes the new layout.

## In Scope

Adjust the timing of the existing region reveal in activity recovery and test both types of lookup.

## Out of Scope

Changing the evidence, keyboard commands, error policy, list paging, backend, sampling, dependencies, large-log work or release.

## Dependencies

FS-093 recovery, FS-179 Escape and verified FS-245.

## Technical Constraints

Keep focus on the persistent region without scrolling to the outgoing alert. Reveal the pending region using its committed layout before paint, only while that region owns focus. Keep the existing sticky inset and nearest behavior. No new timers, listeners, state, IPC or reserved height. Keep the 200 ms progress interval.

## Acceptance Criteria

- Keyboard and pointer retry reveal the pending region in its current size after the error disappears. Keep the reading message and focused region visible, including after an oversized error.
- Retain focus on the region through success, move to the retry action for a further retryable failure and retain terminal error fallback. Holding Enter must not trigger a second request or minute activation.
- Initial reads, ordinary steps and responses after the user leaves the region must not acquire retry focus. Preserve Escape, selected evidence and exact request counts.

## Test Cases

Check the DOM at reveal time for both pending summaries. Include short and oversized failures, repeat, delayed success and failure, leaving focus, normal steps and initial reads.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs246-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs246-recovery-1
git diff --check
```

Compare FS-245 and candidate Windows applications with the 49-minute Spring fixture. Use compact and split windows with keyboard, pointer and replacement progress. Check focused region bounds and hit tests while retry requests are held, subsequent success and failure, exact calls, fixture hashes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Two focused tests caught both panels scrolling while the error was still mounted. After the change all 15 focused cases passed. All listed commands passed, including 540 frontend tests, 116 portable navigation checks, 203 Windows observations identical to FS-245 and eight recovery checks. The seven navigation input hashes matched and 14 exclusive locks passed.

Six Windows pairs compared FS-245 (58a4c201) and FS-246 (d4e52da5) using the same 27,939-byte Spring log at 660, 691 and 960 pixels wide and 520 high. Each width covered keyboard and pointer activation, with replacement progress in one run. Fail both activity lookups after selecting the first minute and pattern. Align the short error to the bottom. Retry through a second short failure, a wrapped error, an oversized error and success. Hold each reply and send a repeated Enter. Of 48 pending regions the baseline clipped four after short errors and 12 after oversized errors. The candidate displayed and hit-tested all 48, with the focused neighbor region after a short failure at 960 moving from y=446–529 to y=437–520. All 12 recoveries kept visible focus. Each run made five requests per lookup, including the initial attempt. The scoped page and original sample were each read once. All 12 probe input hashes and exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests and this task.

## Risks

A scroll triggered by an initial load, snap back after Escape, activation on key repeat or movement of the focused step.

## Open Questions

None.

## Review Focus

Layout timing, local focus ownership, keyboard safety and independent recovery of both panels.

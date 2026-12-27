# FS-258: Keep peak clicks through timeline delivery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Allow a second timeline peak to be clicked while the preceding peak page arrives. Keep the intended scope and preserve normal pointer and keyboard behavior.

## Context

In the FS-257 comparison a large change in scroll offset could accompany normal anchoring of the pattern list. A separate paired press and release showed actual lost clicks. The time locator disappeared while waiting. Its return moved WARN down 41 pixels during a press at the button center. The release missed and left the wrong filter active.

## In Scope

Stabilize peak positions across delayed timeline loads. Preserve the natural layout of the minute locator when peaks establish a nonempty timeline. Keep it unavailable until its page is confirmed. Check the retained list, direct scope and native click delivery.

## Out of Scope

New commands, peak ranking, automatic retry, new keyboard actions, disabling native anchoring, retaining stale rows or feedback, opening changes, dependencies, large logs or releases.

## Dependencies

FS-046 severity peaks, FS-062 minute location, FS-072 pattern peak, FS-137 pointer stability, FS-229 pending lookup, FS-235 keyboard focus and FS-257 visible controls.

## Technical Constraints

Use actual layout without fixed pixel constants or replayed clicks. Keep pending and failed states clear of active locator controls and retire old lookups. Preserve focus order, bounded page requests, native scrolling, normal manual browsing of the pattern list and 200 ms open progress. Avoid new timers and global listeners.

## Acceptance Criteria

- Hold the pointer at the center of a second peak while a page for another peak arrives. The original button stays under the pointer through release. Activate its intended minute once, retrieve the exact page and pattern scope, and preserve pointer focus. Include ordinary and replacement views.
- Keep the locator unavailable during pending and failed reads, prevent lookup submission and retire stale drafts and responses. Restore normal lookup with the confirmed page. Leave the empty timeline without a locator.
- Preserve keyboard jumps and retry, re-entry and partially visible controls, supersession and selected evidence on a repeated jump. Do not move focus from the pattern list or defeat native anchoring while browsing below the peaks.

## Test Cases

Delayed success, failure and recovery, pending lookup retirement, second peak on an in-flight page, continued navigation, empty and multi-page results, narrow and two-column windows with and without replacement progress.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs258-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs258-recovery-1
git diff --check
```

Use the FS-235 three-page Spring fixture on Windows. Click ERROR or pattern frequency, defer the real timeline reply, press WARN, deliver the pending page and release at the original point. Inspect hit targets, click counts, selection, requests and focus. Also check manual scrolling and banner coverage. Compare hashes and exclusive locks, request independent review and check required push CI for the exact commit.

## Local Evidence

The original page removed the minute locator on the first jump. All 19 focused cases passed with the new unavailable state, including a superseded lookup, a missing target and successful retry. A test initially used a newer array method than the build target supports. Checking the complete request list resolved the type error. The listed checks passed with 628 frontend tests, 118 portable checks, 203 Windows navigation observations identical to FS-257 and eight recovery checks. Seven paired hashes and 14 exclusive locks matched.

Six Windows pairs compared FS-257 (f9ba7af9) and FS-258 (6556760a) using 6,784 bytes from FS-235 at widths 660, 691 and 960 by height 520, with and without a controlled replacement. Hold the real second page after clicking ERROR or pattern frequency. Press the center of WARN, deliver the page and release at the same coordinates. On FS-257 all 12 presses missed after a 41-pixel displacement and required another click. On FS-258 all 12 hit unchanged button coordinates, fired one trusted click, retained pointer focus and selected 1970-01-01 00:15. Each sequence requested timeline indices 1, 0, 1, 0 and four matching pattern pages.

Two additional pairs at 660 by 520 covered progress and cancellation error banners. With no manual scroll the selected row was visible. When scrolling down to read patterns the heading and first row kept their screen coordinates. With just two pixels of the peak initially exposed above the patterns, ordinary progress still allowed a reveal. With the larger error banner WebView kept the pattern list fixed and the peak moved out of view before the reveal decision, leaving the selected minute behind the banner in both builds. Native scroll anchoring remained enabled. All 16 comparison hashes and exclusive locks passed.

## Expected Files

Desktop Investigation, MinuteLocator, App tests and this task.

## Risks

Accidentally enabling lookup before a valid page arrives, preserving a stale lookup, blocking natural anchoring or breaking keyboard flow.

## Open Questions

None.

## Review Focus

Native press and release, unavailable form state, request and focus ownership and no stale evidence.

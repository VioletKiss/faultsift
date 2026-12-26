# FS-211: Verify directed hex selections during native byte steps

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Detect truncation, lost direction or shifted selection in a packaged desktop reader even when the byte address and rendered page remain correct.

## Context

FS-210 fixed a WebView2 regression across marker changes. The maintained driver checks that selections retire on format changes. Its ordinary byte steps use a collapsed selection. Focus behavior in the portable DOM tests differs from Windows, so keep a real regression check in the driver.

## In Scope

Two same-page steps in the existing annotated selection sequence. Add portable negative checks, update the exact checkpoint count and describe the Windows procedure.

## Out of Scope

Application changes, new files of synthetic data, clipboard access, extra launches during a single navigation run, new privileges, release work and performance tests.

## Dependencies

Verified FS-210 and the FS-206 driver, FS-109 original selection range, FS-120 sample membership and FS-161 format transitions.

## Technical Constraints

Use the original fixture bytes and page start for the expected hex positions. Inspect the live anchor and focus without reconstructing the selection after activation. Use the existing address wait, full evidence checks and trusted WebView2 input. No fixed delays, new hooks into the application, recording of selected text or changes to the seven fixtures.

## Acceptance Criteria

- At byte 306 with the original text interval [306, 406), select [306, 319) backward in hex, click Next byte and verify byte 307. Select [314, 321) forward, activate Previous byte by keyboard and verify byte 306.
- Reject collapsed, reversed, shifted, clipped or incorrect text even with the correct address. Preserve the original text range, membership, sample, page, focus, visible marker and next action. Leave a live native selection for the existing return to text and verify retirement.
- Preserve 180 prior observations in order. Two Windows runs must agree at 182 checks. The FS-209 build must fail the first new check after 34 matching observations.

## Test Cases

Directed character offsets, single native range, annotation boundaries, wrong direction, changed digits, empty or shifted endpoints, format retirement, marker visibility, input digests and file release.

## Verification

```text
node --check docs/acceptance/desktop/selection.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/selection.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs211-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs211-nav-2
```

Run the negative control expecting a selection failure after 34 matching checks.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs210/baseline/faultsift-desktop.exe target/fs211-before-210
```

Check executable and input hashes, report order and exclusive access after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed syntax, formatting and diff checks passed. The 98 portable tests include the two directed selections with 22 negative cases. Two isolated Windows runs using the verified FS-210 build produced identical 182-check reports for navigation. Removing the two new checks yielded all 180 previous observations in order.

The FS-209 control exited 1 after 34 matching checks. On the first pointer step the browser returned anchor 302 and focus 297 with just `e8 b0` instead of anchor 335 and focus 297. The candidate preserved both directed selections through the pointer and keyboard steps and retired the final one on return to text. Executable and fixture digests matched for the reference, two positive runs and control. Each of the 28 inputs passed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop selection helper, navigation runner, portable tests, acceptance guide and this task.

## Risks

Deriving expected text from the page under test, masking a stale selection by resetting it, mistaking the original text interval for the native hex range and false success on an older build.

## Open Questions

None.

## Review Focus

Independent expected offsets, live browser range after actual input, original evidence and retirement guarantees, negative control and deterministic reports.

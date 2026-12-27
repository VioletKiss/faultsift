# FS-257: Respect timeline controls hidden under replacement progress

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Respect manual scrolling when a delayed minute jump finishes while replacement progress completely covers its focus target.

## Context

In a 691 by 520 Windows window the pending heading occupied y=48 to 68 under a 77-pixel replacement banner. FS-256 moved focus to the minute and scrolled 65 pixels on arrival. A pointer peak can also scroll the window after its button disappears under the banner. Scroll padding includes extra space for focus outlines and cancellation errors and cannot establish actual occlusion.

## In Scope

Apply the visible top of the timeline to delayed transfers and reveals from the reader, keyboard peaks, time locator, retry and pointer peaks. Include replacement cancellation errors.

## Out of Scope

Changing the banner, opening or cancellation policy, page sizes, selection, ordinary pager and neighbor behavior, scroll anchoring, host commands, large logs, dependencies or releases.

## Dependencies

FS-127 reader transfers, FS-180 locator focus, FS-235 keyboard peaks and verified FS-256.

## Technical Constraints

Use the live replacement banner at the existing visibility decision. Do not track its height or introduce listeners, timers, state, extra requests or layout polling. Preserve 200 ms progress sampling.

## Acceptance Criteria

- When the focused timeline heading is fully covered at arrival, keep focus there and do not reveal the minute or retry in the window. Keep the correct row aligned and selected inside the list or make the error available for explicit retry.
- If a clicked peak has disappeared behind the banner, do not scroll the window to a late row. Retain pointer focus and existing selection and query behavior.
- Respect actual partial visibility even within the focus margin. Preserve ordinary handoff, explicit fresh retry, focus departure, re-entry and existing behavior without a replacement. Keep original evidence for reader jumps.

## Test Cases

Fully covered, exact edge and partially exposed heading, keyboard and pointer peaks, sample and activity jumps, direct minute lookup, temporary failure and retry. Include an enlarged banner with a cancellation error.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs257-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs257-recovery-1
git diff --check
```

Compare Windows builds with a real three-page timeline, a controlled replacement and delayed timeline results. Measure actual banner and control positions, focus and window reveal calls. Include a temporary failure, manual retry, partial visibility and narrow pointer cases. Check input hashes, exclusive locks, independent review and exact-commit CI.

## Local Evidence

Five of 21 focused cases failed on FS-256. All passed on FS-257, including a heading exactly at the banner edge, a one-pixel exposure inside the focus margin, a pointer peak and a locator failure after the banner grew. All listed checks passed with 628 frontend tests, 118 portable checks, 203 Windows observations identical to FS-256 and eight recovery checks. Seven paired navigation hashes and 14 exclusive locks matched.

Six Windows pairs compared FS-256 (6742e1bc) and FS-257 (f9ba7af9) with the 6,784-byte Spring fixture from FS-235 at 660, 691 and 960 by 520. Hold a replacement open at 128 bytes or display a failed cancellation. The measured banner bottoms were 77 and 116 pixels at the two smaller widths, 56 and 95 at 960. Hold real timeline deliveries for sample, activity and peak jumps. Position the heading bottom eight pixels under or two pixels past the banner. Include a retried success and an injected failure with fresh retry.

FS-256 moved focus and called scrollIntoView on all 30 covered headings, including six failures. FS-257 kept their focus and window position with no reveal calls. Both builds transferred focus in all 12 partially visible cases and all six deliberate retries. In four additional narrow pointer checks, focus stayed on the peak in both builds. WebView layout still moved the window by 393 pixels on the two covered pointer cases without a scrollIntoView call in either build. Native anchoring remains separate from this handoff. The requested pages, selected minutes and internal alignment matched. All 12 comparison hashes and locks passed.

## Expected Files

Desktop Investigation, App tests and this task.

## Risks

Confusing reserved scroll padding with the banner rectangle, losing a visible focus handoff or interfering with native scroll anchoring.

## Open Questions

None.

## Review Focus

Live geometry at delivery, correct focus ownership, unchanged request and internal row behavior.

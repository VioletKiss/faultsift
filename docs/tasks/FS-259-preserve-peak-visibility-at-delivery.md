# FS-259: Preserve peak visibility at timeline delivery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Reveal a peak's selected minute when its activated button was still in view as the page arrived, even if inserting the rows moved it behind the replacement banner.

## Context

FS-258 preserves the button during an overlapping click. With a 116-pixel cancellation error banner at 660 by 520, the peak still extended to y=118 before delivery. WebView kept the pattern section anchored during the commit. Checking afterwards found the peak at y=-234 and left the selected minute behind the banner.

## In Scope

Use actual visibility immediately before a successful timeline delivery for the focused pointer peak. Keep the selection and internal alignment independent of the window reveal.

## Out of Scope

Changing layout or native anchoring, new shortcuts, pointer focus policy, keyboard jumps, retry policy, ranking or host requests, dependencies, releases or large logs.

## Dependencies

FS-046 and FS-072 direct peaks, FS-235 focus ownership, FS-257 covered controls and verified FS-258.

## Technical Constraints

Use the same activated button and live banner geometry. No scroll listeners, polling, timers, global changes, extra page requests, retained rows or per-scroll state. Preserve 200 ms open progress.

## Acceptance Criteria

- When delivery moves the still-focused peak from partially visible to hidden, reveal the selected minute inside its list and window once. Preserve focus on the peak and the exact requested scope.
- If the button was already covered or offscreen just before delivery, only align the selected minute internally. Respect actual browsing of the pattern list even if layout brings a button back onscreen.
- Require the original click and uninterrupted focus. Leaving and returning or focusing another peak does not reclaim the jump. Keep repeated deliberate clicks, keyboard entry and retry, late replies and the FS-258 press and release behavior.

## Test Cases

Partial exposure, exact bottom edge, reverse movement, manual scroll, focus loss and re-entry, ordinary progress and cancellation errors, repeated click and keyboard recovery.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs259-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs259-recovery-2
git diff --check
```

Compare Windows builds using real delayed peak pages with the FS-235 Spring fixture and controlled replacement states. Inspect peak, banner and selected row positions together with focus and scroll calls. Recheck a second peak pressed during delivery and natural anchoring on manual scroll. Verify hashes, locks, independent review and exact-commit CI.

## Local Evidence

Two focused cases failed before the change. Independent review found an additional failing case at the top of a window without a banner. All 16 focused cases passed after correction, along with formatting, lint, typecheck, 634 frontend tests, build, 118 portable driver tests and offline release build.

At 660 by 520 without replacement, set the bottom of the 47-pixel button to -1, 0 and 1 pixels before releasing each timeline reply, twice per position. The first build (20af3239) issued 0, 1 and 1 window reveal calls respectively. After correction (025fd00b), counts were 0, 0 and 1 in both directions. The aligned rows already fit, so actual scroll offsets stayed unchanged in both builds. Both inputs matched their hashes and locked exclusively.

Windows matched all 203 FS-258 navigation observations and seven pairs of input hashes and sizes. All 14 files locked exclusively after exit. Eight recovery checks and diff checks passed.

Six Windows pairs compared FS-258 (6556760a) and the corrected build (025fd00b) at widths 660, 680 and 690 with a 520-pixel viewport, a 6,784-byte Spring fixture, delayed real timeline replies and controlled progress or cancel failure. With 2, 10 or 22 pixels of the peak exposed, the baseline missed 12 of 18 reveals. All 18 now revealed once, as did all six ordinary jumps. None of the 30 covered, pattern-reading or changed-focus cases requested window scrolling. The selected minute was aligned inside the list and peak focus and request sequences were preserved. All 12 files passed hash and exclusive lock checks.

Six additional Windows runs repeated FS-258 at widths 660, 691 and 960 with and without progress. Releasing the mouse over the second peak at unchanged coordinates produced one trusted click in each of 12 overlaps, with the expected minute and page requests. All six input hashes and locks passed.

## Expected Files

Desktop Investigation, App tests and this task.

## Risks

Replaying permission from a retired activation, shifting the window after manual scrolling, measuring too late or remounting controls.

## Open Questions

None.

## Review Focus

Snapshot timing and lifetime, both visibility transitions and original user focus and selection.

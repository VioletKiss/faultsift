# FS-128: Verify minute navigation in the Windows desktop smoke

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions in pattern minute counts, row visibility and keyboard handoff while navigating a real log.

## Context

The small Spring fixture contains two events of the selected pattern at 00:03 and one at 00:17. Its first sample is at 00:17. Existing evidence assertions check scoped results after navigation but miss an incorrect preview, a clipped timeline row or focus left on the panel heading.

## In Scope

Extend the Windows navigation driver and its portable tests. Document the extra checkpoints.

## Out of Scope

Application changes, new fixtures or dependencies, network or CI changes, new response overrides, large logs, performance or release work.

## Dependencies

FS-122 smoke, FS-125 adjacent counts, FS-126 step visibility and FS-127 direct jumps.

## Technical Constraints

Reuse the two synthetic logs, 660×520 viewport, real WebView2 keyboard input and existing bounded waits. Preserve all 106 existing checkpoints in order. Derive expectations from the fixture. Do not focus the destination in the driver or use timer delays to settle the UI.

## Acceptance Criteria

- Verify the current minute and both direction controls after the earliest jump and after stepping both ways. Check the 14-minute distance, destination count, exact UTC title, accessible description references and disabled endpoint. Confirm each preview against the reached scope.
- Check the entire selected minute row against both the scrolling list and the window. Check focus and visible keyboard indicator on that row for reader jumps and on the initiating control after stepping.
- Hold Enter on the sample-minute action while outside the sample minute. Require the repeated keydown and release on the selected row with no extra activation. Verify retained source and the original scoped evidence.
- Add portable negative tests and show failures on the retained FS-124 and FS-126 binaries. Run twice against FS-127, compare the new checks, retained checkpoints, fixture hashes and exclusive locks after exit.

## Test Cases

Earliest and latest, existing and absent neighbor, different destination counts, stale or inaccessible descriptions, clipped focus or row, wrong key target and repeated activation.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/minutes.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/minutes.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs128-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs128-nav-2
```

Run these negative controls separately and check the specific rejection and retained prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs125/baseline/faultsift-desktop.exe target/fs128-before-124
node docs/acceptance/desktop/run_navigation.cjs target/fs127/baseline/faultsift-desktop.exe target/fs128-before-126
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All syntax, formatting and diff checks and 41 portable tests passed. The two Windows runs against FS-127 produced identical sequences of 113 checks, including the original 106 in order. At 00:03 the next preview showed one match at 00:17. The reverse preview showed two at 00:03. Both direct jumps focused the row. The two neighbor steps retained their respective controls. The held sample jump produced four input events with the repeat and release on the selected row.

Both older binaries exited with code 1 after the same six checks. FS-124 failed the preview assertion with missing counts and the older hint structure. FS-126 passed that assertion and failed focus on the earliest row. Across the baseline, two positives and two negatives, the executables and all ten fixture files matched their recorded hashes. Each fixture passed two exclusive lock and unlock cycles after exit.

## Expected Files

Desktop navigation driver, minute helper, portable navigation tests, desktop acceptance README and this task.

## Risks

Comparing a destination with itself, hidden stale counts, sampling before settlement, confusing a focused heading with the selected row or masking a missing focus handoff by setting focus in the driver.

## Open Questions

None.

## Review Focus

Fixture independence, keyboard event order, visible indicators, exact target descriptions, preservation of earlier coverage and bounded driver work.

# FS-098: Exercise replacement progress and keyboard recovery on Windows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make the compact desktop replacement workflow reproducible while an investigator is reading a selected byte in a previous file.

## Context

FS-095 through FS-097 cover held Enter, a persistent replacement banner and an optional pending filename. A real small scan may finish before the first poll. For a deterministic UI regression check, retain the real first file and control only the replacement commands in the isolated test document.

## In Scope

Extend the existing desktop navigation run and its portable checks. Exercise cancellation failure, retry and keyboard recovery with the existing synthetic evidence, real input and controlled replies. Document the boundary of the test.

## Out of Scope

Application or release changes, Tauri permissions, native scan timing, large fixtures and multi-GiB performance runs.

## Dependencies

Use the verified FS-097 build and FS-092 navigation coverage.

## Technical Constraints

Keep the same CLI, fixture, picker, process isolation, byte lock cleanup and all 50 earlier checks. Intercept only the four opening commands during the final scenario. Never modify product code, a global installation or another window. Restore the original bridge and listeners even on assertion failures. Keep the report free of log content and paths to selected files. Do not retry assertion failures.

## Acceptance Criteria

- Start replacement via Ctrl+O from an existing evidence control. Verify preparation, a named sample and subsequent counts-only sampling on the same request. Use exact large counters, check the displayed name and full safe tooltip, and retain the previous file identity.
- Keep the previous byte, pending name, progress and Cancel visible while reading. Verify frozen feedback during cancellation even when a late poll completes. Verify a visible failure, focus recovery, successful retry, and waiting for the worker before clearing progress.
- Hold Enter through the retry and return to the original button. Require a trusted repeated keydown there and no resulting click. Recheck selected evidence, minute, mode and marker against the original fixture.
- Reject wrong request or sampling behavior, invisible or stale feedback and unintended repeat clicks. Run the current build twice and show that a build predating the pending filename fails.

## Test Cases

Compact WebView2, long synthetic name with multiple direction controls, decimal values above the JavaScript safe integer range, in-flight poll during cancellation, failed cancellation and successful retry, focus restoration while Enter is still down.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/replacement.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs098-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs098-nav-2
git diff --check
```

Compare both fresh reports, run a negative control and check fixture hashes and lock release. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All 23 portable tests passed. The FS-097 release build produced identical results in two fresh 59-check runs at 660 × 520. The first 50 checks matched the previous driver. A negative run with the FS-095 executable passed the original 50 checks and failed the first replacement visibility assertion. All three 38,543-byte fixtures retained their original hashes and could be opened for exclusive read access afterward.

The position check compares the onscreen byte coordinates and the reader's own scroll offsets. WebView2 compensated for the cancellation alert by moving the outer scroll offset by 39 pixels while the byte remained in place.

## Expected Files

Desktop acceptance driver, replacement helper, navigation tests and guide, and this record.

## Risks

False positives from scripted clicks, timing races, masking an extra command or stale label, disrupting existing coverage, or confusing controlled UI checks with a real native cancellation.

## Open Questions

None.

## Review Focus

Command isolation, timing independence, signed-off keyboard behavior, actual visibility, independent expectations and failure cleanup.

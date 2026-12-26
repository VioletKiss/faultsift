# FS-151: Verify byte readout re-entry and repeat jumps in the desktop smoke

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a rejected address draft distinct from the actual byte and catch a hidden readout on the last lines of a hex page.

## Context

FS-149 fixed stale address drafts after explicit repeat jumps. FS-150 made room for wrapped byte details and evidence notices in a short window. Unit tests cannot measure actual WebView layout. The existing Logback direction fixture has a known non-ASCII Logger target near the page end, two notices and an exact independent byte oracle.

## In Scope

Extend the compact Windows evidence check, add portable positive and negative assertion tests and describe the sequence in the desktop guide.

## Out of Scope

Application or release changes, new fixtures, command overrides, changes to dependencies, CI or permissions, large logs or performance measurements.

## Dependencies

FS-110 selection checks, FS-114 reader re-entry, FS-148 preview driver and the verified FS-149 and FS-150 fixes.

## Technical Constraints

Use the existing isolated WebView, four bounded synthetic files and trusted WebView2 input. Preserve existing checks in order. Focus only the initiating control or source of a text selection. Do not repair focus, scroll or form state from the driver after a jump. Compare to fixture positions independent of the UI. Reuse the current page without overrides. Keep all waits bounded, output limited to synthetic evidence and the original cleanup path.

## Acceptance Criteria

- In the existing 660 by 520 scoped Logger flow, reject 00, then explicitly activate the same preview destination. Recover byte 8176, with no remaining error or stale draft. Keep the highlighted evidence and active minute.
- Select the original Logger direction control and following character in text. Ctrl+Enter returns to the expected byte with the exact selected range. Reject 00 again, then use the reader shortcut. The draft and linked validation error must remain while the confirmed marker, address, value, UTF-8 unit and range feedback are visible together. Keep focus on the source.
- Check the exact page, marker, sample, field and scope throughout the reveals. Keep the following message jump. Reject stale or cleared drafts, lost selection, missing or obscured details and wrong bytes in portable tests.
- Reproduce the previous 133 checks on both successful runs. Check deterministic output and hash and exclusive lock recovery after exit. FS-148 must fail the repeated-jump check. FS-149 must fail visibility.

## Test Cases

Malformed bytes and earlier control, rejected leading zeros, same-byte jump, text selection across a three-byte control and an ASCII suffix, keyboard re-entry, wrapping, visible feedback, next-page message and two previous executables.

## Verification

```text
node --check docs/acceptance/desktop/selection.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/preview.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/selection.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/preview.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs151-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs151-nav-2
```

Inspect the completed prefix and failure for each negative control separately.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs149/baseline/faultsift-desktop.exe target/fs151-before-148
node docs/acceptance/desktop/run_navigation.cjs target/fs150/baseline/faultsift-desktop.exe target/fs151-before-149
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Syntax, format and diff checks and all 53 portable tests passed. The FS-150 executable produced identical lists of 136 checkpoints on two runs. The original 133 checkpoints matched the previous report in order and content. The new steps confirmed the repeated jump, the four-byte range and the retained rejected edit on re-entry, before moving on to message byte 8191.

Both negative controls exited with code 1. After 132 matching checkpoints FS-148 still showed 00 instead of 8176 on repeat. FS-149 passed that step and failed at the next one, with the correct selected byte but a readout that was not fully visible. Executable and fixture hashes matched for the baseline, both successes and both controls. All 20 generated files allowed two cycles of exclusive opening, locking and unlocking after exit.

## Expected Files

Desktop preview, navigation and selection helpers, portable navigation tests, desktop acceptance README and this record.

## Risks

Letting a draft define the expected marker, checking visibility before focus settles, using the underlying text as a byte address, missing a stale error or disturbing the next jump.

## Open Questions

None.

## Review Focus

Distinct explicit and focus-only actions, exact bytes and state, post-action geometry, negative controls and unchanged previous coverage.

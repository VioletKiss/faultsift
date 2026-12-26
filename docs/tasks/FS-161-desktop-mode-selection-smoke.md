# FS-161: Verify native selection across reader mode changes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch stale browser selections that silently change a destination or intercept the first key after switching the desktop reader.

## Context

In WebView2 a range spanning annotated fields can survive a format change. A component test can inadvertently collapse the range on focus. Extend the existing packaged smoke using the sixth fixture and two actual drags. Relying on a programmatically cleared selection would hide the original failures.

## In Scope

Add native drag, button activation and immediate key checks to the navigation acceptance driver. Include portable validation of the new assertions and update the desktop guide.

## Out of Scope

Product changes, new fixtures, large logs, clipboard operations, API and CI changes, dependencies, release records or permissions.

## Dependencies

FS-158 single-page fixture and navigation smoke, FS-159 hex selection retirement and FS-160 byte jumps from selected text.

## Technical Constraints

Keep the invocation, all six bounded inputs and the first 144 checks unchanged. Derive expected text and hex from fixture bytes. Use real WebView2 input. Confirm the annotated selection survives until the initiating click and validate the result without repairing focus, selection or scroll. No raw evidence in reports. Restore temporary event listeners and never retry a failed assertion.

## Acceptance Criteria

- Drag backward from the hex message into its logger and click the mode button. Check selection retirement, exact text and sample, button focus and absence of byte feedback. Immediate Enter must restore plain hex without confirming a byte or range.
- Drag forward across the annotated text and follow the first direction notice. Verify exact position, focus, byte value, UTF-8 unit and visible readout without a native or confirmed range. Press Right without refocusing. Verify the next byte in the same scalar and sample.
- Exercise portable rejection cases. Run the current build twice and compare the previous 144 results and all inputs. Verify FS-158 fails on the reverse transition and FS-159 fails on the forward jump. Check digests and file release after exit.

## Test Cases

Both directions across annotated fields, non-ASCII message, absent drag, wrong direction or button, stale or premature selection removal, false marker, incorrect address or byte, blocked arrow and lost focus.

## Verification

```text
node --check docs/acceptance/desktop/drag.cjs
node --check docs/acceptance/desktop/breaks.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/drag.cjs docs/acceptance/desktop/breaks.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs161-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs161-nav-4
```

Run the following negative controls separately and check for the expected assertions and completed prefixes.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs159/baseline/faultsift-desktop.exe target/fs161-before-158
node docs/acceptance/desktop/run_navigation.cjs target/fs160/baseline/faultsift-desktop.exe target/fs161-before-159
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Four syntax checks, 62 portable tests, both formatting checks and diff checks passed. Both final Windows runs on FS-160 passed all 148 checks with identical results. The first 144 match the previous report. The reverse drag returned to exact text and plain hex without a marker. The forward drag followed U+200E to byte 69 and the next Right key moved to byte 70.

Two early runs stopped after 146 checks because the forward drag did not create a selection. The driver now aims inside the first half of a character and confirms the held move and actual crossing before releasing. An isolated probe passed three consecutive round trips. With the final driver FS-158 exited 1 after 144 checks on a retained hex selection and FS-159 exited 1 after 146 checks on a retained text selection. Both completed prefixes matched the passing runs. Executable and fixture digests matched across the applicable builds and inputs. All 30 files from the baseline, two final runs and both controls allowed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop navigation driver, drag and fixture helpers, portable tests, desktop guide and this task.

## Risks

A missed drag passing as a normal toggle, early selection loss, checking only a label, new focus masking a lost destination, stale event handlers or an unrelated failure in the controls.

## Open Questions

None.

## Review Focus

Trusted actions, selection direction and ownership at activation, exact postconditions with no driver intervention, deterministic negative controls and cleanup.

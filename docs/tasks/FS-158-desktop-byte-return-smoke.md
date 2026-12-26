# FS-158: Verify byte details and blank lines across desktop view changes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Detect when a visible marker loses its readout on resize or returns to a different line in the decoded log.

## Context

FS-156 and FS-157 corrected two rendering errors in WebView2. The existing smoke verifies a selected marker and a class after reflow. None of the five generated inputs has an empty CRLF line. A separate small Logback sample can exercise both failures with the current driver and avoid changing previous byte expectations. A visible CR rectangle alone cannot identify a blank line.

## In Scope

Add a bounded case to the packaged navigation smoke using the existing invocation, picker, resize and keyboard helpers. Add portable assertions and explain the scenario in the desktop acceptance guide.

## Out of Scope

Product changes, permissions, CI configuration, dependencies, release records, performance work or real user files.

## Dependencies

FS-131 marked reflow, FS-151 byte feedback, FS-155 desktop smoke, FS-156 paired readout and FS-157 blank line return.

## Technical Constraints

Keep all five fixtures and all 140 prior checkpoints intact. Add one isolated single-page file under the fresh run directory. Record and recheck its size and hash. Use a real application, trusted input and bounded progress checks. Do not modify the viewport, focus or selection to repair the result after an action. Keep scripts portable outside GUI activation and avoid storing original evidence in the report.

## Acceptance Criteria

- Confirm the exact marked byte and readout in a compact viewport, then widen without changing the height. Check real reflow, the same reader and marker, visible outline, focus, contents, address, value and readout geometry including hit testing.
- Locate each byte of a blank line's CRLF separately. Verify exact raw positions before returning and the actual line after each switch. Compare both scroll positions and the line relative to the preceding nonempty line. Keep the control visible and focused, preserve original text and clear byte state. Reject the previous line even if the CR itself is visible.
- Validate fixture offsets and rejection cases with portable tests. Run the updated smoke twice on FS-157. Check the previous 140 steps and file hashes, cleanup and reproducible results. Use FS-155 and FS-156 as negative controls for the readout and blank line respectively.

## Test Cases

Wrapped source with non-ASCII content, both evidence notices, width-only reflow, a clipped status, a wrong byte, an earlier blank line, lost focus, stale byte information, disturbed scroll and unchanged inputs.

## Verification

```text
node --check docs/acceptance/desktop/breaks.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/preview.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/breaks.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/preview.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs158-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs158-nav-2
```

Run the negative controls separately and inspect the assertion message and completed prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs156probe/baseline/faultsift-desktop.exe target/fs158-before-155
node docs/acceptance/desktop/run_navigation.cjs target/fs157lines/baseline/faultsift-desktop.exe target/fs158-before-156
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The listed syntax and formatting checks, 60 portable tests and diff checks passed. Both final Windows runs on the FS-157 build completed the same 144 checks. Their first 140 results and original five fixture digests matched the preceding run. The new file has 7,204 bytes. The reader kept its first byte and readout through reflow. Returning to text from LF 5403 and CR 5402 revealed the same blank line, with the mode control focused and both scroll positions within one pixel.

An early trial used different starting positions for the two mode changes. The final driver places the initiating button at the window bottom and verifies that starting condition before each Enter. It only observes after the switch. FS-155 then exited with status 1 on a clipped byte readout after 141 checks. FS-156 exited with status 1 on a clipped blank line after 143 checks. Both completed prefixes matched the positive run. Executable hashes and all input sizes and hashes matched. Each of the 29 files across the preceding run, two positive runs and two controls allowed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop acceptance driver, scenario and shared observation helpers, portable tests, guide and this contract.

## Risks

False passes from checking the wrong rendered rectangle or only the marker, stale content, misleading synthetic positions or arbitrary waits.

## Open Questions

None.

## Review Focus

Independent offsets, identical paired destinations, complete readout, trusted input and actual reflow, stable old checkpoints and cleanup.

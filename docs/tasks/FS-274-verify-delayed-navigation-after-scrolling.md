# FS-274: Verify delayed navigation after scrolling

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the scrolling protections for list, minute and source navigation reproducible in regular Windows acceptance.

## Context

FS-271 through FS-273 used isolated local comparisons. The seventh fixture already has two pattern pages at 00:17, a selected first sample across two segments and a known split CRLF. Use it after the existing source recovery checks. Reusing the real pending replies avoids adding fixtures, picker activity or synthetic success data.

## In Scope

Three more desktop navigation checkpoints with portable tests for the bounded observation bridge and command checks. Update the guide and expected count.

## Out of Scope

Application changes, extra files to open, large logs, altered fixtures, native input outside the isolated WebView, dependency and release work.

## Dependencies

FS-177 frequency fixture, FS-237 keyboard peak return, FS-242 evidence recovery, FS-271 and FS-272 and verified FS-273.

## Technical Constraints

Use the current session, keyboard helpers and a compact window. Hold only the appropriate successful host replies. Return them unchanged, forward errors and arguments, bound command history and restore the bridge on exit. Keep raw data out of the report.

## Acceptance Criteria

- Turn to the second pattern page, scroll away from the heading and release the reply. Keep heading focus and window position. Verify the expected range and return to page one and its first pattern.
- Mark a byte locally, repeat the selected minute lookup and scroll to the marker before releasing the exact hit. Require a page-zero hit at 00:17 with no neighbors and no error or choices on delivery. Keep the locator focused on 00:17, the same evidence and marker visible and perform no page read for this lookup.
- Jump to byte 8192 and scroll the panel below the window before delivery. Keep the heading and scroll position. Verify the hex page, highlighted LF, marker inside the pane and an explicit return to the byte without another read.
- Verify session and command sequence, including independent reads for the selected pattern. Preserve all 209 earlier records in order. Require two identical 212-checkpoint runs. FS-270, FS-271 and FS-272 should each stop at the corresponding new observation.

## Test Cases

Real delayed replies, incorrect or extra requests, rejected, malformed, inexact or late replies, restoration while held, exact scope, focus and geometry before and after delivery, evidence and explicit return.

## Verification

```text
node --check docs/acceptance/desktop/departure.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/departure.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs274-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs274-nav-4
```

Expect the three previous builds to fail at their respective checks. Confirm the reason and completed prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs271/baseline/faultsift-desktop.exe target/fs274-before-271-2
node docs/acceptance/desktop/run_navigation.cjs target/fs272/baseline/faultsift-desktop.exe target/fs274-before-272-2
node docs/acceptance/desktop/run_navigation.cjs target/fs273/baseline/faultsift-desktop.exe target/fs274-before-273-2
```

Verify executable and fixture identities and exclusive access after exit. Require independent review and exact-commit CI.

## Local Evidence

Independent review found that the pending indicator could also disappear on a failed lookup. A new regression test reproduced a wrong minute being held. The bridge now requires the intended exact reply, and the desktop check also inspects the locator value and excludes errors and gap options after delivery.

All four syntax checks, 132 portable tests, both formatting checks and the diff check passed. Two runs on FS-273 (61f1c83cb79ba29fc6b1a572f612c7489684fbf3effb058266d181a5c0c95f7b) produced the same 212 records. Removing the pattern turn, minute lookup at byte 5403 and source jump to 8192 at positions 206 through 208 recovered all 209 records from target/fs273-nav-1 in order.

All three controls returned 1 for the expected assertion after matching the earlier checkpoints. FS-270 (7500e55b) stopped after 205 at the late pattern turn. FS-271 (77e2bb09) stopped after 206 at the late minute lookup. FS-272 (69c02cc5) stopped after 207 at the late source jump. Verified the four executable identities and all 48 input lengths and hashes across the six reports. Each input allowed exclusive opening and locking after exit.

## Expected Files

Desktop acceptance departure helper, navigation, portable tests, runner, README and this task.

## Risks

Matching the wrong command, advancing before layout, relying on focus without checking geometry or losing previous coverage.

## Open Questions

None.

## Review Focus

Isolated observation, request bounds and cleanup, before and after geometry and whether each older executable exposes a different regression.

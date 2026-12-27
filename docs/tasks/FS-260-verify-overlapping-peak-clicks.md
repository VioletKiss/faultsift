# FS-260: Verify overlapping peak clicks during timeline delivery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the second peak click working when the first peak's timeline arrives between mouse press and release. Cover the FS-258 regression in regular Windows acceptance.

## Context

The seven current inputs fit on the first timeline page. FS-258 reproduced a 41-pixel shift and lost WARN click with a temporary driver. A compact two-page Logback input can exercise the real host and layout without modifying any earlier observations.

## In Scope

Append a single journey in the same WebView with two checkpoints, a generated eighth file, portable driver tests and guide updates.

## Out of Scope

Product code, host or IPC changes, new dependencies, replacement simulation, unrelated keyboard or scrolling scenarios, performance runs and releases.

## Dependencies

FS-138 pointer checks, FS-237 keyboard peaks, FS-258 stable peak controls and the verified FS-259 executable.

## Technical Constraints

Use a fresh session and the existing native picker. Hold one fulfilled timeline response, preserve host receiver, arguments, values and errors. Release any held response on exit, restore the bridge and remove listeners. Bound event and request recording. No fixed delays, repeated click attempts, synthesized DOM events, manual focus or repositioning between press and release. Keep raw evidence out of reports.

## Acceptance Criteria

- In a 660 by 520 viewport, click ERROR for 00:31, hold its second timeline page, then press WARN for 00:00. Require actual trusted input before releasing the response.
- After rendering 00:31 and its exact pattern, the original WARN button must still have focus, unchanged geometry and the original hit point. Release there once. Verify trusted event sequence, focus, selected 00:00 and its exact pattern. Require only the corresponding timeline and pattern page pairs for the same session, including initial load.
- Two FS-259 runs must match all previous 203 observations and yield identical 205-check sequences. FS-257 must stop at the displaced control after the same 203 observations. Validate all eight inputs on each exit.

## Test Cases

Successful and rejected host results, late delivery and early cleanup, missing and duplicate reads or input events, wrong scope, session or coordinates, changed focus, hit target or geometry.

## Verification

```text
node --check docs/acceptance/desktop/overlap.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/overlap.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs260-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs260-nav-2
```

Run the following negative control and check its exact failure and completed prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs258/baseline/faultsift-desktop.exe target/fs260-before-258
```

Check executable and input hashes, sizes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All four syntax checks, 123 portable tests, both formatting checks and the diff check passed. The eighth input is 2,272 bytes with 32 occupied minutes and 33 events. Two runs on FS-259 (025fd00b) returned identical 205-check sequences. All 203 earlier observations matched the FS-259 reference.

FS-257 (f9ba7af9) exited 1 after the same 203 checks at the original WARN hit test after the ERROR page rendered, before mouse release. The reference, both successful runs and the negative control each used a single launch. Executable hashes, 31 input hashes and sizes and 31 exclusive locks after exit matched.

## Expected Files

Desktop acceptance overlap helper, navigation driver, runner, portable tests, guide and this contract.

## Risks

Reading before input delivery, stale DOM or session data, accepting a different click, or leaving a held promise on failure.

## Open Questions

None.

## Review Focus

Unchanged prior observations, host passthrough and cleanup, hit testing at fixed coordinates, real input and evidence for the negative control.

# FS-197: Guard keyboard access to the pending name in the desktop smoke

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Detect a clipped pending filename that cannot be inspected with the keyboard, including a regression that moves the retained evidence when focus crosses the progress banner.

## Context

FS-196 exposed a native 279-pixel jump that a component test with simulated layout cannot measure. The Windows navigation driver already owns a controlled replacement with a long basename and a marked byte. Extend that sequence in place to exercise FS-195 notation and FS-196 keyboard access without another open.

## In Scope

Exercise the pending name after the counters-only sample. Add six deterministic checkpoints, portable rejection tests and guide updates. Reuse the same retained evidence, seven synthetic fixtures, progress bridge and cancellation sequence.

## Out of Scope

Application and host changes, changes to actual files, paths, release records, extra fixtures, new bridge commands, dependencies, CI configuration and large-file measurements.

## Dependencies

Verified FS-196. Preserve FS-098 replacement ordering, existing native navigation coverage and FS-195 annotation rules.

## Technical Constraints

Use real WebView2 keyboard input. No scripted focus or scrolling during the inspection. Check painted text geometry and the actual source and marker. Keep listeners and diagnostic data bounded, restore the bridge on errors, and retain only checkpoint summaries in the report. Preserve all 170 existing records and their order.

## Acceptance Criteria

- Test a clipped basename containing repeated spaces, zero-width text, a literal direction label and real direction controls. Preserve exact safe title and text, full decimal counters, retained identity, controls and marker visibility.
- Use Shift+Tab, a right arrow, End, Home, End and Tab. Check trusted input, name focus and visible outline, overlapping movement, actual terminal suffix visibility, return to the start and offset reset with Cancel focused. Require unchanged reader offsets and marker screen coordinates throughout.
- Keep the late progress, failed cancellation, held retry and focus restoration checks. Add portable negative tests for each new failure class.
- Run twice on the verified FS-196 build with identical records. The FS-195 build must fail at the new inspection after the same 108 earlier checks. Verify hashes and file release.

## Test Cases

Wrong labels or counts, unreachable or obscured name, untrusted keys, missing focus cue, wrong scroll endpoints, hidden suffix, lost focus, moved marker or reader and unchanged cancellation flow.

## Verification

```text
node --check docs/acceptance/desktop/replacement.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/replacement.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs197-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs197-nav-2
```

The negative control must exit nonzero after the first 108 checkpoints.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs196/baseline/faultsift-desktop.exe target/fs197-before-196
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All three syntax checks, 95 portable tests, both formatting checks and diff checks passed. Two isolated Windows runs of the verified FS-196 executable produced 176 identical checkpoints. Removing the six pending filename checkpoints recovered the previous 170 in order, including the exact counters, ignored late sample and held cancellation retry.

The negative control ran FS-195 and exited 1 with “Pending filename unreachable” before the new focus checkpoint. Its 108 completed records matched the positive prefix. The executable and all seven fixture digests matched the reports for the reference, both positive runs and the control. Each of the 28 inputs passed two post-exit exclusive open, lock and unlock cycles. The controlled progress replies do not measure scan throughput or cancellation latency.

## Expected Files

The desktop replacement helper, navigation runner, portable tests, desktop acceptance guide and this task.

## Risks

False positives from measuring only a numeric offset, reporting a scripted action as a real key, observing old state before layout settles, disturbing held retry tracking or weakening the earlier checks.

## Open Questions

None.

## Review Focus

Independent expectations, visible suffix and exact position evidence, isolation, cleanup, valid negative control and no application changes.

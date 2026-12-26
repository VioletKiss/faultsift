# FS-206: Exercise rejected progress during a replacement in the Windows smoke

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make the standard Windows navigation suite detect a misleading progress display or a lost Cancel action when a progress reply is malformed or inconsistent with the open snapshot.

## Context

FS-203 rejected invalid progress in a separate probe. The maintained replacement sequence already checks a clipped name, exact large counters, late replies, a failed cancellation, retry and the original marker. Extending this sequence can guard all those behaviors in the presence of bad samples without a second replacement.

## In Scope

Four rejected replies in the existing controlled sequence, corresponding portable negative tests, total checkpoint count and guide. Keep the seven synthetic logs and the live navigation path.

## Out of Scope

Application, host or polling changes, extra fixtures or commands, installer and release checks, CI configuration, dependencies or performance measurements.

## Dependencies

Verified FS-205, FS-203 sample validation, FS-197 pending name inspection and FS-098 replacement control.

## Technical Constraints

Specify the expected reply disposition in the driver independently of application state. Hold the following poll before inspecting the UI so an unchanged screen cannot satisfy a check immediately after sending the bad reply. No fixed sleep. Keep the existing bridge teardown, command validation, cancellation event ordering and bounded reporting. Preserve the previous 176 observations in order.

## Acceptance Criteria

- Inject an overshoot and a malformed counter with a misleading name before any accepted sample. Require preparation with no counts, percentage or basename and continued name requests. Then require the original valid named sample.
- After a valid scan reading, change the length without a backwards move. After finalization, regress by a single byte at the same length. Preserve exact readings, name, phase, Cancel focus and retry feedback, plus the visible original marker and reader position.
- Retain held Enter handling and the original release checks. Add portable tests for invalid UI states and the name-request rule.
- Two Windows runs on verified FS-205 must match at 180 checkpoints. A negative run on FS-202 must fail before the first new checkpoint after the same 106 records. Check executable and input digests and file release.

## Test Cases

Premature name or meter, wrong name request flag, wrong exact bytes at an unchanged percentage, regression from EOF, lost retry feedback, focus or retained evidence.

## Verification

```text
node --check docs/acceptance/desktop/replacement.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/replacement.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs206-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs206-nav-2
```

The control must fail after 106 completed records.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs203/baseline/faultsift-desktop.exe target/fs206-before-203
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All syntax and formatting checks, the 97 portable tests and the diff check passed. Two isolated Windows runs of the verified FS-205 build returned 180 identical records. Removing the four new records reproduced all 176 previous records in order. The new checks preserved preparation, the first accepted byte at 0.0%, finalization and the cancellation retry.

The FS-202 control exited 1 after the same 106 earlier observations. It entered the scan phase on 11 of 10 bytes instead of remaining in preparation. Executable and seven fixture digests matched the reports for the reference, both positive runs and the control. The 28 inputs each passed two exclusive open, lock and unlock cycles after exit. These injected progress samples do not measure scan throughput or cancellation latency.

## Expected Files

Desktop replacement helper, navigation runner, portable tests, desktop acceptance guide and this contract.

## Risks

Inspecting a stale frame, incorrectly consuming a discarded name, masking a bad call in the bridge, weakening cancellation or making the suite depend on timing.

## Open Questions

None.

## Review Focus

Independent expectations after the next poll, exact byte values and focus, existing command guards, deterministic positive and negative controls, no product changes.

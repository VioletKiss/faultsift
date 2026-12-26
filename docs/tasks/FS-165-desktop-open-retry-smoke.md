# FS-165: Exercise manual open recovery against the desktop host

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch the case where the user is invited to retry a failed open but the host keeps rejecting it as busy.

## Context

The FS-163 component tests simulate transport failures and separate Rust tests cover unstarted registrations. A simulated replacement alone cannot detect a disagreement between them. Reuse the final marked reader of the Windows navigation smoke, forward real registrations to Rust and restore the bridge before an ordinary picker retry.

## In Scope

Three consecutive rejected attempts in the isolated test window, recovery through the previous reader and publication through the native picker. Add portable checks for the invocation hook and assertions. Document the new checkpoints.

## Out of Scope

Application changes, artificial host success, new fixtures, raw logs in the report, altered CI configuration, dependencies, permissions, release records or large inputs.

## Dependencies

ADR-0008, FS-098 isolated replacement hook, FS-116 return to evidence, FS-161 desktop navigation, FS-162 shortcut, FS-163 ordered opens and verified FS-164.

## Technical Constraints

Use the existing six bounded fixtures and unchanged driver invocation. Only wrap the isolated WebView bridge during fault injection. Bound retained state, restore the bridge on all paths, do not forge success or retry failed tests. Use real key events, the existing picker and genuine host reads. Preserve all 148 earlier checkpoints and their order.

## Acceptance Criteria

- From the sixth fixture's marked reader use Ctrl+O on three separate user attempts. Discard a successful host registration reply, drop a registration before delivery, then let registration succeed and drop the start before delivery. Distinguish a rejected host registration from an injected failure. Reject unexpected commands, missing or reused identifiers and mismatched starts.
- Check the safe communication error and recovery actions, same retained source and marker, no residual progress and a return to the exact byte after each failure. No additional evidence reads during the failed attempts.
- Restore unmodified invocation before a fresh open of the same fixture. Observe the new focused file heading, old evidence removal and a fresh exact text page with a cleared draft and no marker.
- Exercise portable failure paths. Compare two successful Windows runs with the prior 148 checks. The FS-162 control must stop on the stranded registration before a picker retry. Verify all input and executable hashes and file release.

## Test Cases

Real host acknowledgements versus rejections, dropped commands, overlapping or automatic retries, identity and command order, frozen bridge namespaces, cleanup on failure, retained evidence, safe recovery and successful replacement.

## Verification

```text
node --check docs/acceptance/desktop/retry.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/retry.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs165-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs165-nav-2
```

Check this negative control separately. Require a nonzero exit at the third registration after the first 150 checkpoints.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs163/baseline/faultsift-desktop.exe target/fs165-before-162
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The three syntax checks, all 67 portable tests, both formatting checks and diff checks passed. Both Windows runs on FS-164 passed 152 identical checks. The preceding 148 matched the FS-164 report. All three recovery paths returned to the retained reader at byte 70. The unmodified retry opened the same file in the native picker, focused the new heading and read the exact text with no old byte state.

The FS-162 control exited 1 with "host rejected registration" on the third attempt. Its 150 completed checks matched the passing prefix. The report retains only the completed checkpoints. The specific failure came from the driver's exception. Across the baseline, both runs and the control, verified the executable hashes and all six inputs per run. All 24 files passed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop navigation driver, retry helper, portable tests, desktop guide and this task.

## Risks

Masking host errors as injected failures, calling the picker before a valid registration, passing on a stale error or stale evidence, unbounded command tracking and leaving an altered bridge behind.

## Open Questions

None.

## Review Focus

Genuine host transitions, single-attempt guards, restoration before retry, evidence identity, deterministic failure localization and unchanged baseline checks.

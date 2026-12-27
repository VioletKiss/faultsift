# FS-242: Verify source recovery and reselection on Windows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Protect the path from a selected peak pattern to confirmed source evidence, manual recovery and repeated sample selection in the regular desktop run.

## Context

FS-238 through FS-241 used separate paired Windows checks. FS-237 already ends with the two-segment orders.Minute sample selected at 00:17. Reuse that live session to exercise the four changes with real host responses and keyboard input.

## In Scope

Append four observations to the regular run. Cover the targeted reply changes and request checks with portable tests. Update the expected count and guide.

## Out of Scope

Application changes, new commands, fixtures or file opens, changing the previous observations, large logs, dependencies and release work.

## Dependencies

FS-177 frequency file, FS-233 recovery, FS-237 peak path and verified FS-238 through FS-241.

## Technical Constraints

Only change matching fulfilled replies for the current session. Forward host receiver, arguments, options and errors. Keep bounded call records, restore the bridge even after assertion failure and leave late replies intact. Use existing keyboard input and state observations without fixed sleeps. Report checkpoint names without raw log content.

## Acceptance Criteria

- At byte 8192, substitute an empty highlight for the final LF. Require the absolute-read error, retry focus and recovery of that exact marked byte.
- Switch to the last sample. Substitute a zero minute count and require a page error and manual retry. Confirm the real 00:03 evidence while scope stays at 00:17.
- Mark a local byte, then press Enter on the selected last sample. Prove activation, unchanged evidence node, marker and selector focus with no new query.
- Switch back to the first sample. A false one-segment count must lead to a page error and a retry that restores the first of two segments.
- Confirm the same selection throughout. No unconfirmed source may appear with the retry. Check exact ordered reads including each retry, recovered bytes, highlights, coordinates, mode and focus.
- Two Windows runs produce identical 203 observations with the previous 199 unchanged. Builds immediately before FS-238, FS-239, FS-240 and FS-241 each fail at the corresponding new check.

## Test Cases

Matching and mismatched sessions and queries, malformed and rejected host results, cleanup before delivery, duplicate or missing requests, wrong destinations, selection loss and incorrect recovered evidence.

## Verification

```text
node --check docs/acceptance/desktop/source.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/source.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs242-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs242-nav-2
```

Expect failure for these controls and verify the completed prefix and failure reason.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs238/baseline/faultsift-desktop.exe target/fs242-before-238
node docs/acceptance/desktop/run_navigation.cjs target/fs239/baseline/faultsift-desktop.exe target/fs242-before-239
node docs/acceptance/desktop/run_navigation.cjs target/fs240/baseline/faultsift-desktop.exe target/fs242-before-240
node docs/acceptance/desktop/run_navigation.cjs target/fs241/baseline/faultsift-desktop.exe target/fs242-before-241
```

Check input hashes, executable identities and post-exit exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All four syntax checks, both formatting checks, 116 portable tests and the whitespace check passed. Two Windows runs on the FS-241 executable (`0c576520cda5cc71bd8f5659ae40343dd651c4c2bdc22d4a053d424d813cd494`) produced identical 203-check sequences. The first 199 observations matched target/fs241-nav-1.

The four controls each exited with code 1. The builds before FS-238, FS-239 and FS-241 did not offer the expected highlight, minute and segment retries after 199, 200 and 202 observations respectively. The build before FS-240 failed the marker and focus assertion after 201 observations. Each completed prefix matched the successful runs. All seven reports including the baseline used one launch each. Verified executable identities, 49 fixture hashes and sizes, and 49 exclusive locks after exit.

## Expected Files

Desktop acceptance source probe, navigation driver, tests, runner count, guide and this task.

## Risks

Masking a genuine host failure, passing without a real activation, accepting a stale source or extra reads, or leaking a probe after a failed assertion.

## Open Questions

None.

## Review Focus

Real host delivery, restoration, state transitions, exact call checks, evidence and negative control prefixes.

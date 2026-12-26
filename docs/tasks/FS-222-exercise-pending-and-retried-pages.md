# FS-222: Exercise reader paging feedback and retry on Windows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make delayed source navigation, unusable responses and keyboard recovery reproducible in the fast desktop acceptance run.

## Context

FS-219 found that the status above the pager could disappear from view and the return button could move horizontally. FS-220 and FS-221 recovered from unusable fulfilled replies. Unit tests lack the rendered WebView geometry, and the earlier isolated probes are local only.

## In Scope

Hold real source responses on the first sample of the existing Windows navigation fixture. Check page control position, visible feedback, dismissal, exact errors, manual retry, real recovered data, scope and request order. Include portable negative tests and update the guide and runner count.

## Out of Scope

Product code, additional launches or files per run, large logs, sleep-based assertions, dependencies, release work and changes to unrelated checkpoints.

## Dependencies

Verified FS-221, the existing navigation fixture, bridge restoration, visible-element checks, FS-219 through FS-221 and the exact page and byte checks.

## Technical Constraints

Use the isolated document only. Forward requests to the actual host. Hold responses one at a time and fault only the intended two successful results. Restore the bridge and release pending work on all exits. Use existing keyboard input and checks. Do not move focus or scroll during a pending measurement. Use bounded observations without raw source in reports.

## Acceptance Criteria

- With a pager button at the foot of the compact window, exercise Next and Home in text and Previous in hex. Check all four button edges, retained focus and viewport, disabled guard, a single visible loading status outside busy navigation, and no old bytes. Repeat Enter while held and require no duplicate command.
- Invalidate a byte response and a relative page response. Verify the expected retry action, current focus and absence of old data. Retry both with Enter. Check identical command arguments and exact evidence, marker or scroll position as appropriate. Return to the starting text page with Home focused before continuing.
- Preserve all 187 previous checkpoints, ordered and unchanged. Two identical Windows runs must reach 193. Require older builds to fail at the added observations. Preserve hashes and release all inputs.

## Test Cases

Movement on either axis, hidden feedback, lost focus, stale evidence, extra or changed requests, incomplete cleanup, controlled faults, byte target, page contents and valid retries.

## Verification

```text
node --check docs/acceptance/desktop/paging.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/paging.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs222-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs222-nav-2
```

Expect these pre-FS-219, pre-FS-220 and pre-FS-221 controls to fail at the first affected step after 22, 24 and 25 matching observations, respectively.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs219/baseline/faultsift-desktop.exe target/fs222-before-219
node docs/acceptance/desktop/run_navigation.cjs target/fs220/baseline/faultsift-desktop.exe target/fs222-before-220
node docs/acceptance/desktop/run_navigation.cjs target/fs221/baseline/faultsift-desktop.exe target/fs222-before-221
```

Verify executable and fixture digests, exclusive access on exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Syntax and formatting checks, all 107 portable tests and the diff check passed. Two complete runs of the FS-221 Windows executable produced identical sets of 193 checkpoints. Removing the six paging records preserved all 187 original observations in order. Five held page turns each received both Enter presses. The observed requests in order were pages 1 and 0, absolute byte 8399 twice, then pages 2, 2, 1 and 0 of the same first sample. The second request in each pair followed manual retry.

Three older executables stopped after the expected matching prefixes. FS-218 failed the status visibility assertion after 22 checks. FS-219 did not present byte retry after 24 and FS-220 did not present page retry after 25. The reference, two complete runs and three negative controls matched their executable and seven input digests. All 42 inputs allowed two exclusive open, lock and unlock cycles each.

## Expected Files

Desktop acceptance helper, navigation sequence, portable tests, runner count, desktop guide and this contract.

## Risks

A false pass from measuring only one axis, checking after resolution, missing a second invocation or leaking interception into later checks.

## Open Questions

None.

## Review Focus

Actual pending state, visibility, identity, exact retry arguments, old-build controls and unconditional cleanup.

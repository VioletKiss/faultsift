# FS-248: Confirm native edit key delivery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish missing input delivery from an incorrect selection or draft in the Windows navigation suite.

## Context

The first FS-247 run saw 357 after Escape. Two unchanged runs and separate input checks did not reproduce it. That observation alone cannot establish why it happened. The driver queues commands on a socket and reads immediately after selection and Escape. The segment Enter check observes only a release. Waiting for a desired value could conceal a real editing bug.

## In Scope

Confirm actual delivery on the retained input for End, both selection arrows, both Escape keys and segment Enter. Keep the existing replacement and insertion sequence and verify each resulting state independently.

## Out of Scope

Application or service changes, general driver transport changes, extra fixtures, clipboard interaction, new dependencies, large logs and releases.

## Dependencies

FS-214 native edit checks and the verified FS-247 Windows build.

## Technical Constraints

Track one expected key pair at a time in the isolated document. Check trusted non-repeating keydown and keyup, order, key, target and modifiers. Do not retain typed content, wait for a desired result, retry an input, repair a field or use fixed delays. Detach observers and restore the bridge on exit. No change to application sampling or permissions.

## Acceptance Criteria

- Independently confirm each expected pair before checking its effect. Do not accept an earlier release, a partial pair, other controls, wrong modifiers or untrusted events.
- Retain all existing selection, focus, draft, segment validation, evidence, command and restoration checks. An unchanged draft after a delivered Escape must still fail.
- Match all 203 existing Windows observations twice on FS-247. Show that delayed delivery is handled and that malformed input and a bad result fail at the corresponding stage.

## Test Cases

Initial idle state, pending down, release, consecutive arrows, wrong input or key, repeat, out-of-order events, unexpected modifiers, cleanup, delayed delivery and incorrect draft.

## Verification

```text
node --check docs/acceptance/desktop/edits.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/edits.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs248-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs248-nav-2
```

Use isolated test controls to delay a pair, corrupt its delivery and block the intended edit without losing the key events. Check failure locations, identical successful reports, executable and input digests and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All syntax, format and diff checks passed. Both added tests failed before the key observer existed. All 118 portable tests now pass. Two unchanged Windows runs with the FS-247 executable (dbed81e3) matched all 203 reference observations in order.

In a local wrapper, hold the byte Escape until the delivery check. The previous driver reached the draft assertion with 357 after 33 checks. The new observer returned false before delivery and again after only keydown. Releasing keyup then let all 203 checks pass. Three separate controls exited 1 after the same 33 checks. Shift+Escape failed the delivery check. A missing keyup timed out at byte Escape. Preventing the application from handling a delivered Escape still failed the original discarded draft assertion with 357. The replacement bridge was restored in all five controls. These controls establish sensitivity to delayed delivery and incorrect edits. They cannot determine the cause of the original FS-247 observation.

The executable digest matched across the reference, both standard runs and all five controls. All 56 input sizes, hashes and exclusive locks passed.

## Expected Files

Desktop edit helper, portable navigation tests, driver guide and this task.

## Risks

Consuming a stale release, leaking an observer into later checks, weakening assertions, or mistaking a lost key for a product failure.

## Open Questions

None.

## Review Focus

Real delivery preceding state checks, retained negative sensitivity, bounded tracking and teardown on failure.

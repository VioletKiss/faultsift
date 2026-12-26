# FS-217: Verify navigation feedback at the window edges

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Detect a focused navigation field or its response leaving the window during invalid byte entry and retry of a missing minute.

## Context

Checking the error string or DOM visibility alone permits text below the viewport. The isolated probes for FS-215 and FS-216 exposed a bottom-edge byte error and an offscreen focused time after activating a retry from the top edge. Both paths can be exercised on the existing first sample.

## In Scope

Add two checkpoints after the FS-214 edits. Use the first real document, a rejected byte offset and one controlled minute failure followed by a held real gap response. Include portable negative tests and update the desktop guide.

## Out of Scope

Production changes, new fixtures, additional launches per run, OS clipboard input, timers, dependency changes, large logs and release work.

## Dependencies

Verified FS-216 and the FS-214 desktop driver, FS-215 validation and FS-216 lookup visibility.

## Technical Constraints

Keep the existing isolated window and bridge restoration on every exit. Use keyboard input. Scroll to arrange a verified starting edge before the action only. Do not repair focus, positioning or content between activation and observation. Inspect live bounds and hit tests in addition to text. Preserve the evidence, scope and request sequence.

## Acceptance Criteria

- With the byte field near the lower edge, submit 00. Confirm visible input, selected draft, linked whole error and retained source without a read. Repeat after deliberate scroll. Escape must clear the edit.
- Fail a valid 00:04 lookup once. Position the visible retry near the upper edge with the field entirely above it. Press Enter and hold the real result. Verify field focus and visibility together with the pending message and then the gap including 00:03 and 00:17. Require exactly two attempts and no page or evidence requests. Dismiss without changing scope.
- Keep all 185 prior checks, including the later held-key and replacement paths. Get two identical 187-check Windows runs. Require the pre-FS-215 and pre-FS-216 executables to fail on their respective new cases.

## Test Cases

Out-of-bounds edges, transparent, CSS-hidden, occluded or empty elements, wrong feedback, lost focus, unexpected calls, missing choices, selected draft and identity retention.

## Verification

```text
node --check docs/acceptance/desktop/feedback.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/feedback.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs217-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs217-nav-4
```

Expect these two negative controls to stop after 29 and 30 matching records respectively.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs215/baseline/faultsift-desktop.exe target/fs217-before-215-2
node docs/acceptance/desktop/run_navigation.cjs target/fs216/baseline/faultsift-desktop.exe target/fs217-before-216-2
```

Verify order, digests, exclusive access after exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Independent review identified that a fully transparent element could still pass the original bounds and hit test. The new negative case reproduced this. Require CSS visibility and opacity checks on the field, response, choices and their time labels.

Syntax, formatting, diff checks and all 103 portable tests passed. The verified FS-216 binary produced two identical sets of 187 Windows checkpoints. Removing the two feedback records preserved the original 185 in order. Both byte submissions restored the visible linked alert and selected 00. The first 00:04 request failed under driver control. The second held its real reply through the loading check before exposing the two expected choices. No other bridge calls were observed in either case.

The FS-214 executable stopped after 29 matching observations with "byte feedback outside window". FS-215 stopped after 30 with "loading field outside window". The reference, both successes and both negative controls matched their executable and seven fixture digests. All 35 inputs allowed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop acceptance helper, sequence, runner count, portable tests, guide and this task.

## Risks

A false pass due to a weak initial position, viewport clipping, automatic browser scrolling, leaked interception, early release of the result or a failed check at an unrelated step.

## Open Questions

None.

## Review Focus

Actual starting edges, hit tests, transition timing, command counts, coverage on both controls, original observations and cleanup.

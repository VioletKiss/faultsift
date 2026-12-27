# FS-261: Verify visibility on delayed peak jumps

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Check that a late timeline page respects a reader who has scrolled to patterns, while a partly visible, focused peak still reveals the selected minute.

## Context

FS-259 reproduced a missed reveal when a cancellation error covered all but two pixels of the peak. The two-page FS-260 input reproduces this at 660 by 520 and can exercise both outcomes in the same session. Native anchoring can change scroll offsets while keeping the same content on screen.

## In Scope

Extend the last Windows journey by two observations. Reuse the real two-page session, pointer driver and isolated replacement controller. Cover the checks in portable tests and the Windows guide.

## Out of Scope

Application or host changes, large logs, separate opens or new fixtures, new dependencies, progress policy, unrelated focus behavior and releases.

## Dependencies

FS-257 banner geometry, FS-259 delivery visibility and verified FS-260.

## Technical Constraints

Control replacement and cancellation only in the test document. Keep timeline and pattern requests real. Hold each requested timeline result once, bound records and restore the bridge, outstanding replies and listeners. Use actual banner geometry. Do not repair focus or scroll after delivery or use fixed sleeps.

## Acceptance Criteria

- With a cancellation failure visible, click ERROR and hold the real 00:31 timeline page. Scroll to the patterns while the page is pending. Require a fully covered peak, stable visible pattern heading and first row across delivery and correct internal minute alignment.
- Click WARN for 00:00 and leave two pixels of the button visible below the banner. The selected row must be fully visible in the list and window after delivery. Both jumps must keep actual pointer focus and the expected single pattern, session and exact reads.
- Run FS-259 twice and match all 207 observations, including the existing 205 in order with unchanged inputs. FS-258 must pass the reading-position check and fail at the partial reveal.

## Test Cases

Positive and negative geometry boundaries, premature or duplicate delivery, both page directions, wrong session or scope, focus and hit target, native anchoring, cleanup with outstanding work.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs261-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs261-nav-2
```

Run the negative control and check the failure and completed prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs259/baseline/faultsift-desktop.exe target/fs261-before-259
```

Compare executable and input hashes and sizes. Check exclusive locks after exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Four syntax checks, 125 portable tests, both formatting checks and diff checks passed. Two Windows runs of FS-259 (025fd00b) each passed all 207 checks in the same order. The first 205 matched the FS-260 reference. All three runs used the same eight inputs.

FS-258 (6556760a) completed the same 206 observations through the ERROR reading-position check and exited 1 at the hidden WARN minute assertion. All four reports used one launch each. Executable hashes, 32 input hashes and sizes and 32 exclusive locks after exit matched.

## Expected Files

Desktop acceptance overlap helper, navigation driver, tests, runner count, guide and this contract.

## Risks

Accepting incorrect preconditions or an obscured row, confusing window offsets with reading position, releasing the wrong page or stranding a test hook.

## Open Questions

None.

## Review Focus

Actual held results and user-visible geometry, correct scope and focus, teardown, sensitivity to FS-258 without weakening previous checks.

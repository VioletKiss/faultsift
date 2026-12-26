# FS-155: Verify long class origins and reader stability on Windows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Cover the path from a pair of similar patterns to a specific character in the original exception, including reflow and activity arriving after the jump.

## Context

FS-152 through FS-154 corrected equal class previews and two ways to lose a recently located character. DOM unit tests cannot establish real line wrapping, hit testing or WebView scroll compensation. The existing split cause spans two pages but its full name fits in the preview. Add a dedicated small input so all four earlier fixtures retain their offsets and earlier assertions.

## In Scope

Extend the Windows navigation smoke, portable assertions and desktop instructions. Reuse the isolated picker, existing invocation interception mechanism and cleanup. Defer the result of one real pattern activity request for this scenario.

## Out of Scope

Application behavior, release records, real user logs, additional dependencies, new command responses, CI setup and performance measurements.

## Dependencies

FS-107, FS-118, FS-151 navigation coverage, FS-152 class origins, FS-153 edge visibility and FS-154 activity anchoring.

## Technical Constraints

Add just one generated Logback file smaller than 128 KiB. Use a fresh output path, record its length and digest and verify it after exit. Use bounded waits and keyboard activation. After the jump, never repair focus or scroll from the test. Hold only the real result without changing it. Restore invocation on success or failure and release outstanding work. Keep portable tests independent of Windows.

## Acceptance Criteria

- Show distinct primary origins on two rows with identical bounded class previews and the same short cause. Verify the offsets against fixture bytes. Select a later minute that has only the repeated pattern and retain the first origin and the 1 / 2 count.
- From Last, jump to the end of the first primary class. Verify the active sample, scope, original page, selected bytes, annotated class and last character independently. The final character must be visible and hit-testable in the focused source before and after changing the window from wide to compact. Require actual reflow.
- Deliver the previously held activity result in the compact layout. Verify that it changes the activity panel, keeps the same character within one pixel and preserves inner scroll, focus and source identity. Detect duplicate activity and extra source reads.
- Retain the previous 136 checks in order. Compare two passing runs, validate fixture hashes and lock release, and use FS-151, FS-152 and FS-153 as negative controls for the origins, resize and late activity respectively.

## Test Cases

Distinct tails after a long shared prefix, a shared cause and a repeated group. Include portable failures for incorrect offsets, lost annotation or focus, mismatched bytes, clipping, missing reflow, activity movement and invocation cleanup.

## Verification

```text
node --check docs/acceptance/desktop/activity.cjs
node --check docs/acceptance/desktop/classes.cjs
node --check docs/acceptance/desktop/replacement.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/activity.cjs docs/acceptance/desktop/classes.cjs docs/acceptance/desktop/replacement.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs155-nav-2
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs155-nav-3
```

Run each control separately and inspect the completed checks and reason for failure.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs152probe/baseline/faultsift-desktop.exe target/fs155-before-151
node docs/acceptance/desktop/run_navigation.cjs target/fs153probe/baseline/faultsift-desktop.exe target/fs155-before-152
node docs/acceptance/desktop/run_navigation.cjs target/fs154class/baseline/faultsift-desktop.exe target/fs155-before-153
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Syntax and format checks, all 58 portable tests and diff checks passed. Two final Windows runs on the verified FS-154 executable produced identical sequences of 140 checks. All 136 preceding checks and the original four fixture digests matched FS-154. The new 17,031-byte input distinguishes class starts 68 and 5745. It kept the final Y at byte 8744 visible after reflow and activity settlement. Only the first, last and first source pages were requested alongside the single activity result in the new scenario.

The FS-151 executable failed after 136 checks, missing the first origin label. FS-152 completed 138 checks and lost the last letter on resize. FS-153 completed 139 and lost it after the held activity response. Each negative control exited with status 1 at the expected assertion and had the identical completed prefix. Executable and input hashes matched. All 29 files from the baseline, two final passes and three controls allowed two cycles of exclusive opening, locking and unlocking after exit.

## Expected Files

Desktop acceptance driver, class and activity helpers, replacement hook, portable tests, desktop README and this contract.

## Risks

Checking only the presence of a span, hiding a regression by resetting the viewport or using the application as the oracle, unbounded waits and leaving a command held.

## Open Questions

None.

## Review Focus

Independent fixture positions, timing of the real reply, input and viewport ownership, deterministic evidence, cleanup and negative controls.

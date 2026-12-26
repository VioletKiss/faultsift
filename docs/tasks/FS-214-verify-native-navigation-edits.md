# FS-214: Verify native navigation edits after cancellation and overflow

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the Windows navigation suite sensitive to losing a selected digit after Ctrl+O and to silently submitting the valid prefix of an overlong edit.

## Context

FS-205 and FS-207 needed isolated Windows checks because the browser handles focus selection and UTF-16 truncation before ordinary change events. Add those two cases to the maintained first-page sequence before the existing annotated evidence steps.

## In Scope

A controlled replacement cancelled from the byte-offset edit, native segment input, two new checks, portable negative tests and the driver guide.

## Out of Scope

Application or IPC changes, new files of test data, real system clipboard input, IME simulation, additional app launches per suite, release or performance work.

## Dependencies

Verified FS-213, FS-205 draft selection, FS-207 length guard and FS-212 cancellation acknowledgement.

## Technical Constraints

Use the isolated window and the existing replacement controller for one cancelled request. Restore the bridge on success and failure. Send browser input through the live controls. Do not assign draft values, repair the selection, reload the source, record raw evidence or rely on fixed delays.

## Acceptance Criteria

- On the first page select the middle digit of 307 backwards using keys, cancel Ctrl+O with Enter and verify the same field, selection, direction and focus before typing. Inserting 5 must yield 357. Escape must discard the edit.
- Insert 2 followed by a supplementary rocket into the two-unit segment field. Verify an empty invalid draft and the linked error before and after Enter, then the original segment on Escape. Keep focus and the same source, sample and selected pattern. Neither case may cause a source read.
- Verify all 183 prior observations in order, including the later independent replacement retry. Obtain two identical 185-check runs on FS-213. Confirm that the FS-204 and FS-206 controls fail on the corresponding new check.

## Test Cases

Backward selection, retained draft and next edit, whole-draft overwrite, rejected native insertion, truncated prefix, stale or missing diagnostic, changed focus or source, leaked bridge and an extra read.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs214-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs214-nav-2
```

Run the following controls expecting failure after 27 and 28 matching records respectively.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs205/baseline/faultsift-desktop.exe target/fs214-before-205
node docs/acceptance/desktop/run_navigation.cjs target/fs207/baseline/faultsift-desktop.exe target/fs214-before-207
```

Check report order, executable and fixture digests and file release after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All syntax, formatting and diff checks and all 100 portable tests passed. Two isolated Windows runs with the verified FS-213 executable agreed at 185 checks. Removing the two new checkpoints yielded all 183 original observations in order, including the later cancellation retry. The retained field restored backward [1, 2), the next insertion produced 357 and the invalid segment edit remained empty before and after Enter. No evidence reads during either edit.

On FS-204 the first new check failed after 27 matching observations with the full draft selected forward [0, 3). On FS-206 the second check failed after 28 matching observations with a retained 2. Both controls exited 1. Verified the executable and seven input hashes for the reference, both candidate runs and both controls. All 35 inputs passed two exclusive open and lock cycles after exit.

## Expected Files

Desktop edit helper, navigation driver, portable tests, navigation runner, guide and this task.

## Risks

Checking a stale frame, reselecting the range from the driver, accepting truncation as a valid edit, overlooking extra reads and leaking the replacement interceptor.

## Open Questions

None.

## Review Focus

Actual keyboard selection, native insertion semantics, exact diagnostic and selection state, isolated command lifetime and old-version sensitivity.

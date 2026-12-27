# FS-237: Verify keyboard navigation from a peak to its patterns

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Protect the keyboard investigation path from a global peak through a pending scoped read to the first pattern and its original bytes in the regular Windows acceptance run.

## Context

FS-235 and FS-236 used separate WebView2 comparisons. The regular run already ends on a two-minute file with ERROR and pattern peaks at 00:17. Use that same session after reply recovery to cover both regressions with a real held read.

## In Scope

Append three observations, portable tests for the probe and assertions, and the corresponding runner count and guide. Reuse the compact frequency window, command bridge and exact evidence checks.

## Out of Scope

Product or IPC changes, dependencies, new fixtures, additional opens, changes to existing observations, performance measurements and release work.

## Dependencies

FS-177 frequency fixture, FS-233 reply recovery and the verified FS-236 build.

## Technical Constraints

Pass the original receiver, arguments, options, failures and values through unchanged. Hold only one fulfilled scoped response. Release on cleanup and restore the original bridge and listeners on all exits. Bound observations and never write raw evidence to the report. Use keyboard input and state transitions without fixed sleeps or repositioning after input.

## Acceptance Criteria

- Switch to 00:03. Enter on the ERROR peak must visibly focus the selected 00:17 row while its real pattern page is waiting. Right must visibly focus the return control with visible loading feedback and no stale results.
- On arrival keep focus on that control through a held Right repeat. A fresh Right enters the visible first unselected row for 00:17. Check the requests and session throughout.
- Select the first row with Enter. Confirm its exact source and highlight. Enter on the pattern peak must visibly focus the same minute. Right returns to the selected pattern with the existing source, selection and scroll position intact and no extra reads.
- Two Windows runs must produce identical 199-check reports with the previous 196 observations unchanged and all seven fixture hashes intact. A build before FS-235 must fail at peak focus and a build before FS-236 must fail on the waiting or continuation path.

## Test Cases

Fulfilled, rejected and late results, cleanup with a held reply, wrong session, duplicate or missing reads, keyboard repeat, focus loss and changed evidence.

## Verification

```text
node --check docs/acceptance/desktop/peaks.cjs
node --check docs/acceptance/desktop/replies.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/frequency.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/peaks.cjs docs/acceptance/desktop/replies.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/frequency.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs237-nav-2
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs237-nav-3
```

Run these negative controls and inspect each failure and prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs235/baseline/faultsift-desktop.exe target/fs237-before-235
node docs/acceptance/desktop/run_navigation.cjs target/fs236/baseline/faultsift-desktop.exe target/fs237-before-236
```

Check executable and input hashes, exclusive locks after each exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Six syntax checks, both formatting checks, 113 portable tests and the whitespace check passed. Two Windows runs on the FS-236 executable (`100793b189219c2fb99183df86cbeefecd16b4b57af55ac18f023712855ccc6c`) produced identical 199-check sequences. All 196 previous observations matched `target/fs236-nav-1`. Both runs checked a nonzero reader scroll position before and after the repeat peak jump.

The FS-234 executable stopped with exit code 1 after 196 checks at the ERROR peak minute focus assertion. FS-235 stopped with exit code 1 after 197 checks at pending focus or loading feedback. Both prefixes matched the successful runs. The five reports including the baseline each used a single launch. Executable hashes, 35 input hashes and sizes and 35 exclusive file locks after exit all checked out.

## Expected Files

Desktop acceptance driver, helper exports, tests, guide, runner count and this task.

## Risks

Releasing before input arrives, accepting a fresh key as a repeat, masking a host error, exposing raw evidence or a false pass after duplicate requests.

## Open Questions

None.

## Review Focus

Evidence identity, session and call checks, trusted keyboard transitions, visibility, bounded cleanup, old executable failures at the intended steps.

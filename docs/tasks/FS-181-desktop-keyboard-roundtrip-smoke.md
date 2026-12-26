# FS-181: Exercise keyboard returns and time lookup in desktop navigation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions in FS-178 through FS-180 on real Windows controls using the existing navigation driver and its seventh input.

## Context

The frequency fixture already ends at the last sample of the whole-file leader on page two in hex. This is a useful starting point for returning from that sample's minute, recovering an activity read and navigating to another minute.

## In Scope

Append three checks for keyboard navigation and test their assertions on the portable runner. Reuse the isolated WebView, synthetic frequency file and activity interception helper. Document the actions and results.

## Out of Scope

Product changes, new fixtures, opening user files, new permissions, CI configuration, large-file benchmarks and release work.

## Dependencies

FS-177, FS-178, FS-179 and FS-180. No dependency changes.

## Technical Constraints

Keep all earlier checkpoints and all seven input hashes. Hold only one real activity result for an explicit synthetic temporary failure, forward the retry, bound the observation and restore the bridge even if an assertion fails. Never include file contents in run.json.

## Acceptance Criteria

- From the last sample navigate to its minute and return to the visible, focused fortieth global pattern with the same last sample and exact marked bytes in hex.
- Recover a different pattern's activity from a temporary failure. Send Escape from the focused recovered region and require its own visible selected row, exact original evidence and no duplicate reads.
- Submit a time lookup for the second occupied minute and use Right without refocusing to enter the first scoped pattern. Require the correct visible targets, cleared evidence and counts.
- Two current runs must match. Pre-fix binaries must stop at their respective regression with earlier results intact. Portable tests must reject plausible wrong states.

## Test Cases

Exercise both scopes, a non-first result, activity failure and retry, focus and visibility, wrong group, sample, counts or bytes, duplicate requests, input integrity and bridge restoration.

## Verification

```text
node --check docs/acceptance/desktop/activity.cjs
node --check docs/acceptance/desktop/frequency.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/activity.cjs docs/acceptance/desktop/frequency.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs181-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs181-nav-2
```

For local negative controls run the same navigation command with the FS-177, FS-178 and FS-179 executables, each in a new output directory. Require a failure after 163, 164 and 165 checks respectively. Compare results with the unchanged 163-check baseline and verify executable hashes, unchanged fixtures and file release. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed positive checks passed, including 91 portable tests without skips. The unchanged FS-180 binary passed both 166-check Windows runs at SHA-256 1bc9fbcdc40794fb9c53de3dca6157c7cf053bf8b79365149f26bae9ef7b4dbc. The sequences were identical and the first 163 results exactly matched FS-180. The recovered pattern used two activity requests and one first-sample page. The marked sample spanned bytes [10591, 10656).

Each negative control exited with code 1 and matched the passing sequence up to its first regression. FS-177 stopped after 163 checks at whole-file row focus. FS-178 passed 164 before timing out waiting for Escape to leave the recovered activity region. FS-179 passed 165 before failing the located minute focus check. Each of the six reports including the original baseline matched the executable and all seven synthetic inputs. Two exclusive open and lock cycles succeeded for each input after exit, 84 cycles total.

## Expected Files

Desktop acceptance activity and frequency helpers, navigation driver and runner, portable tests, acceptance README and this task.

## Risks

Forcing focus onto a destination in the driver could conceal a real failure. Selection alone cannot prove focus, visibility or retained evidence.

## Open Questions

None.

## Review Focus

Verify that actions use the actual controls and lookup, failures are isolated, retries are real, and the earlier driver checks are preserved.

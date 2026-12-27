# FS-233: Exercise investigation reply recovery on Windows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make the pattern, timeline and minute reply failures from FS-230 through FS-232 reproducible in the fast desktop acceptance suite. Require a real retry and confirm the evidence and keyboard destination.

## Context

The preceding isolated WebView2 comparisons caught silent incorrect selection, a stuck wait and loss of valid evidence. The standard navigation run already includes a two-minute log with a tied global leader on another page and exact evidence checks.

## In Scope

Append three checks after the existing 193 observations. Reopen the frequency fixture with the existing picker. Alter only the first successful timeline page, target pattern page and minute lookup in this final exercise. Include portable negative tests, update the expected count and the acceptance guide.

## Out of Scope

Product code, new fixtures or launches, additional dependencies, changes to previous observations, large-file runs or release work.

## Dependencies

Verified FS-232 desktop, the FS-177 frequency fixture, existing invoke restoration, keyboard input and exact source checks.

## Technical Constraints

Forward calls to the real host with the original receiver and options. Never replace a rejection with a simulated response. Preserve input hashes, isolate changes to the test WebView and restore the bridge on all exits. Keep observations bounded and exclude raw evidence from reports. No fixed sleeps or automated application retries.

## Acceptance Criteria

- With the initial timeline reply missing, the whole-file pattern list still works. A second-page count inconsistent with the known leader must leave no usable rows or evidence. Explicit retry requests the same page and focuses the correct winner with the exact first sample.
- Manually retry the timeline, restoring both minute rows and entry focus without changing the selected group or re-reading the evidence.
- For 00:17 return a real but different minute. The field stays focused with the draft, selection and evidence unchanged until explicit retry. A valid response reaches 00:17 and its scoped list. Check session, command arguments and cardinality throughout.
- Require two identical 196-check Windows runs, the previous 193 observations as an unchanged prefix and all seven fixture digests. The preceding three executables must stop at the respective new checks.

## Test Cases

Frozen bridge restoration, wrong payload, failed host read, duplicate commands, wrong session, lost focus or evidence, unresolved waits, explicit recovery and cleanup.

## Verification

```text
node --check docs/acceptance/desktop/replies.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/frequency.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/replies.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/frequency.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs233-nav-2
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs233-nav-3
```

The following negative controls must fail at the new pattern, timeline and minute checks after 193, 194 and 195 observations respectively.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs230/baseline/faultsift-desktop.exe target/fs233-before-230
node docs/acceptance/desktop/run_navigation.cjs target/fs231/baseline/faultsift-desktop.exe target/fs233-before-231
node docs/acceptance/desktop/run_navigation.cjs target/fs232/baseline/faultsift-desktop.exe target/fs233-before-232
```

Verify executable and fixture hashes, exclusive locks after exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All five syntax checks, both formatting checks, 109 portable tests and the whitespace check passed. The unchanged FS-232 executable (`def20a102326b1be24fd74da85a48719bb7c02eaeaac73e884f26accf5cf73ea`) produced two identical 196-check Windows runs. The first 193 entries matched `target/fs232-nav-1` exactly.

The FS-229, FS-230 and FS-231 binaries exited with code 1 after matching the first 193, 194 and 195 checks respectively. The failures were the missing pattern retry focus, the missing timeline retry alert and the missing minute retry. Each run used one launch. Across the six reports including the reference, all executable hashes matched the local binaries, all 42 fixture sizes and hashes matched the reference and all 42 files allowed exclusive locking after exit.

## Expected Files

Desktop acceptance driver and tests, frequency exports, runner count, acceptance guide and this specification.

## Risks

Masking regressions by fabricating a successful read, accepting a failure in an earlier step, racing first-page requests, relying on focus before it settles or leaking a bridge hook.

## Open Questions

None.

## Review Focus

Real fulfilled inputs, first fault only, exact command and evidence checks, legitimate ordering of parallel reads and cleanup after failure.

# FS-135: Exercise sample counts and focused result rows in desktop navigation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Make a missing or misattributed sample count and a focused result disappearing across the column breakpoint detectable in the regular Windows desktop smoke check.

## Context

The first file-order sample is in the later, less active minute. The last sample is in the earlier minute with twice as many matching events. The driver already opens both, traverses context and moves focus between the selected minute and pattern. Its current resize check follows a marked byte in the reader.

## In Scope

Validate the visible sample count and the existing jump's description alongside the evidence. Resize with each result list focused while retaining a marked original. Cover the checks with portable failure cases and document the Windows procedure.

## Out of Scope

Application code, new fixtures, alternate IPC responses, browser dependencies, CI changes, releases and large-log measurement.

## Dependencies

FS-132 desktop checks, FS-133 sample counts and verified FS-134 result visibility.

## Technical Constraints

Keep the two small synthetic logs, all 116 prior checkpoints in order and the compact size for all existing checks. Use real WebView2 resizes with bounded waits for layout. Do not refocus, scroll, issue a new offset or manufacture keyboard events in page code to make the checks pass.

## Acceptance Criteria

- When checking first and last evidence verify the exact rendered minute and count for the file-order sample. Validate the jump label and description references in global, matching and different scopes, including direction, selected time and difference on a mismatch.
- Cross the 690 px breakpoint and return with the selected minute and pattern in turn. Require focus, visible indicator, full row geometry within both list and window, unchanged selected rows and single Tab stop, original nodes, marker and exact evidence. Keep the existing focused byte resize exercise.
- Portable tests reject wrong counts and descriptions, missing references, wrong results, lost focus, clipped indicators and stale or missing resize evidence.
- Repeat on FS-134. Check identical positive checkpoints, the ordered baseline, failing prefixes on FS-132 and FS-133, binary and fixture hashes and file lock release.

## Test Cases

Global scope, both directions of the 14-minute mismatch, matching sample, first and last samples, context reads, a byte inside the nested cause, repeated layout changes, keyboard transfers and existing marked-byte navigation.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/minutes.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/minutes.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs135-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs135-nav-2
```

Run the following negative controls separately and inspect their failures.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs133/baseline/faultsift-desktop.exe target/fs135-before-132
node docs/acceptance/desktop/run_navigation.cjs target/fs134/baseline/faultsift-desktop.exe target/fs135-before-133
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 45 portable tests. Both Windows runs on the FS-134 executable produced the same 120 checkpoints with the original 116 unchanged and in order. The new checks widened to 1050×680 and returned to 660×520 on the 00:17 minute and then the selected pattern. All four retained the marker at byte 32968, the 8,194-byte highlighted segment starting at 24781 and the scoped count 1 / 3.

Both negative controls exited with code 1 as expected. FS-132 completed four checks and then lacked the first sample's single occurrence in global scope. FS-133 completed 62 checks before losing the minute focus indicator on widening. Both completed sequences matched the prefixes of the positive runs. Verified the executable and both input hashes in each of the five reports including the baseline. All ten fixture files passed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop navigation and minute helpers, portable tests, desktop acceptance README and this task.

## Risks

Deriving expectations from the UI, treating hidden or stale content as current, testing a newly focused row, masking reflow, sampling geometry too early or disrupting subsequent byte checks.

## Open Questions

None.

## Review Focus

Fixture-derived expectations, accessibility references, node identity, trusted resize events, geometry, cleanup, negative controls and prior coverage.

# FS-132: Check activity counts and byte reflow in Windows navigation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Make the existing desktop regression detect a missing activity endpoint count and a lost byte marker after resizing.

## Context

The Spring fixture has a peak at the earliest active minute and a different last count. The repeated payments selection is in the middle of a long hexadecimal page, where a change of width can move the marker out of the reader. Both scenarios already use genuine evidence and require no additional fixture or read.

## In Scope

Verify rendered activity controls and names before following the first activity link. Change the WebView2 viewport while the repeated selection is marked and verify the same reader, byte, range and evidence. Add portable assertion tests and update the instructions.

## Out of Scope

Application changes, alternate IPC responses, new fixtures, dependencies, CI changes, releases, performance and large-log measurement.

## Dependencies

FS-128 desktop checks, FS-129 activity counts and verified FS-131 byte visibility.

## Technical Constraints

Keep the two synthetic files and all 113 earlier checks intact and in order. Use the same bounded waits and trusted input. Do not scroll, refocus, or re-submit an offset to simulate retention. Keep 660×520 for all existing checks.

## Acceptance Criteria

- Before the first activity jump verify exactly two actions, earliest and peak together at 00:03 with two matches, latest at 00:17 with one. Check the labels, visible counts and complete accessible names with UTC.
- Widen to 1050×680 and return to 660×520 while byte 4328 is marked. Require real resizing, the original source and marker nodes, focus, visibility within both viewports, the original selected range and membership and exact sample, source, offset and value at both sizes.
- Check rejection of incorrect counts, labels, duplicate or hidden actions, a missed resize, replacement nodes and clipped markers. Demonstrate specific failures against FS-128 and FS-130.
- Run twice on FS-131. Verify identical positive checkpoints, the prior ordered baseline, both failure prefixes, binary and fixture hashes, and release of fixture locks.

## Test Cases

Overlapping peak, non-peak endpoint, accessibility mismatch, repeated text, changed line wrapping in both directions, stable byte position, return to the compact layout and unchanged subsequent keyboard navigation.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/minutes.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/minutes.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs132-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs132-nav-2
```

Run these negative controls separately and inspect their failures.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs129/baseline/faultsift-desktop.exe target/fs132-before-128
node docs/acceptance/desktop/run_navigation.cjs target/fs131/baseline/faultsift-desktop.exe target/fs132-before-130
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Syntax, format and diff checks passed along with 43 portable tests. Both Windows runs against FS-131 yielded 116 identical checkpoints, preserving all 113 prior entries in order. Check 6 verified the combined peak's two occurrences and the last minute's one occurrence. Checks 39 and 40 verified the selection [4328, 4336) and the original focused marker at 4328 after widening and narrowing. Neither step entered an offset or moved focus.

FS-128 exited with code 1 after five checks. The 00:17 button lacked its count in both the rendered label and accessible name. FS-130 exited with code 1 after 38 checks at the first resize with a clipped byte outline. Both completed sequences matched the corresponding positive prefixes. The baseline, both positives and both negatives matched their expected executable and input hashes. All ten fixture files passed two exclusive lock and unlock cycles after exit.

## Expected Files

Desktop navigation and minute helpers, portable navigation tests, desktop acceptance README and this task.

## Risks

Using the browser's own values as expectations, duplicate actions, testing an obsolete node, sampling too early, changing the focus under test or relaxing compact-window checks.

## Open Questions

None.

## Review Focus

Deterministic counts, real viewport transitions, independent byte validation, negative controls, cleanup and prior coverage.

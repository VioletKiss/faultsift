# FS-107: Verify pattern distinctions against original evidence in WebView2

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the path from visually similar pattern rows to the correct original logger and exception independently verifiable in the packaged desktop.

## Context

The existing navigation fixture exercises a single pattern. FS-104 through FS-106 used local comparison scripts to exercise several similar patterns. A second small Logback fixture after replacement recovery can test real session replacement, preserve the original byte layout and exercise a variable-width logger in the same window.

## In Scope

Extend the Windows navigation smoke, portable tests and instructions with a second generated input, keyboard selection, scoped hints and source checks.

## Out of Scope

Application, parsing, bridge, release driver or dependency changes, user logs, heavy measurements, new mocks and recording log content in reports.

## Dependencies

FS-098 replacement recovery, FS-102 selection smoke and FS-104 through FS-106 pattern presentation.

## Technical Constraints

Keep the CLI, 660 × 520 viewport, 67 original checkpoints, first fixture hash, cleanup and failure behavior. Use the actual bridge and picker after the existing simulation. Each fixture must stay below 128 KiB and be checked for mutation. Derive expectations from the synthetic input independently of the product.

## Acceptance Criteria

- Open the second log using the real picker after restoring the bridge. Check two same-named classes from different packages and two wrappers sharing the same deepest cause. Check distinct visible hints, available titles, counts, and logger origins for truncated previews.
- Move focus by keyboard without activating the next row. Activate a wrapper, check its exact sample, jump to the end and beginning of its multi-page logger and verify the original spans, focus and visible target edges. Check its primary and cause annotations against the expected source.
- Filter to one minute and restore the whole file. Check compact and expanded labels in the right scopes.
- Reject incorrect labels, hidden targets and offsets or evidence from a different row in portable tests. Require two successful native runs with all previous checkpoints and a negative control on an older binary. Keep reports free of log text and paths.

## Test Cases

Four same-message events, shared truncated logger preview with a non-ASCII tail, overlapping class names, one minute per event, source text across page boundaries and old-binary regression.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/patterns.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs107-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs107-nav-2
git diff --check
```

Reuse the verified FS-106 packaged executable. Compare the first 67 checkpoints with FS-106. Check an older build using a fresh output directory, then verify cleanup, hashes and the failure location. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Syntax, formatting, diff checks and all 29 portable tests passed. Two Windows runs with the FS-106 executable produced identical 73-check arrays. The first 67 matched FS-106 in order and content.
- The 48,782-byte Logback fixture placed the final event at byte 36,537. The Logger links revealed the last character ending at byte 48,584 and the beginning at byte 36,574. The selected sample showed app.db.DispatchException and java.net.SocketTimeoutException. Minute filtering removed the wrapper hint and returning restored it.
- FS-104 and FS-105 both passed the original 67 checks and exited with code 1 at the new label check. FS-104 lacked the distinguishing package prefix. FS-105 lacked the wrapper under the shared cause. The two inputs had identical hashes across all four runs. Each allowed exclusive reopening and locking after exit.

## Expected Files

Acceptance driver and helper, portable tests and instructions under docs/acceptance/desktop plus this task.

## Risks

A reused selection, a matching but incorrect logger prefix, or a hidden label could produce misleading evidence. Verify exact coordinates and rendered contents alongside geometry.

## Open Questions

None.

## Review Focus

Real replacement, fixture independence, keyboard transitions and visibility, original-byte correspondence, bounded reports, cleanup and prior coverage.

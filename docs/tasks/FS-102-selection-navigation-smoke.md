# FS-102: Verify text and byte round trips in the packaged reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions in selecting original evidence, stepping through its bytes and returning to the corresponding line in a compact native window.

## Context

FS-101 exposed a WebView2 selection spanning annotations that survived the mode switch and blocked arrow keys. DOM unit tests alone do not exercise WebView2 focus and scrolling. The current synthetic fixture also has repeated text and malformed bytes before a valid U+FFFD.

## In Scope

Extend the tracked Windows navigation check, its portable assertions and instructions. Use the existing fixture and real packaged reader. Prepare deterministic DOM ranges and activate them using keyboard and pointer input.

## Out of Scope

Product changes, additional dependencies, clipboard access, new fixtures, large scans, release changes and changes to the existing replacement simulation.

## Dependencies

FS-098 desktop smoke, FS-099 byte-to-text reveal, FS-100 previous-page positioning and FS-101 selection activation.

## Technical Constraints

Preserve the existing CLI, all 59 checks, process isolation, cleanup and fixture hash. No new IPC mocks. Compute expectations independently from fixture bytes. Keep raw evidence, selection text and paths out of run.json. No retrying failed assertions.

## Acceptance Criteria

- Start a backward selection across message and primary class, then use Ctrl+Enter. Check the leading byte, step right into the multibyte character and back using real keys without refocusing or clearing the selection in the driver.
- Click the mode button on a later occurrence of repeated text and verify the exact matching byte. Select a valid replacement character after malformed input and verify the original offset and membership outside the sample.
- After each switch check the marker, byte value, input, focus, selected evidence and viewport. Returning to text must clear the byte state and show the corresponding character in its scroll pane and window with focus on the mode button.
- Portable negative cases must reject the wrong occurrence, stale selection or input, lost focus and a hidden character. Run the packaged checks twice and demonstrate failure on a controlled regression.

## Test Cases

Compact 660 × 520 window, reversed annotated range, keyboard steps, repeated frame, malformed prelude, valid U+FFFD, and a return from a deep hex position to text. Retain the existing lock, retry and cancelled replacement checks.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/selection.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs102-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs102-nav-2
git diff --check
```

Use the verified FS-101 release executable. Compare the two fresh reports and all original checkpoints against the prior run. Exercise a negative control in an isolated test window. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Syntax and formatting checks, 26 portable tests and diff checks passed. Both 67-check Windows runs produced identical checkpoint arrays. All 59 prior checks matched the FS-101 run in order and content, including retry and replacement recovery.
- The annotated selection moved from byte 306 to 307 and back. The later frame mapped to byte 4328 and the literal U+FFFD to byte 203. All three text returns exposed the expected character and cleared the input and marker.
- A local negative control intercepted one trusted ArrowRight in the isolated window after the annotated Ctrl+Enter. The unchanged driver stopped at the expected “annotations right” timeout after 15 successful checkpoints and exited with code 1. All three fixtures retained their original SHA-256 and allowed exclusive reopening and locking after process exit.

## Expected Files

Desktop acceptance driver, focused helper, portable tests and README under docs/acceptance/desktop, plus this task.

## Risks

False passes from a duplicated token, focus briefly hiding a selection or checks accepting the correct character outside the viewport. Keep assertions independent of app navigation code.

## Open Questions

None.

## Review Focus

Fixture-derived byte and UTF-16 coordinates, genuine activation and uninterrupted arrow steps, geometric visibility, unchanged original coverage and report contents.

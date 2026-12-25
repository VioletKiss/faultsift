# FS-113: Verify keyboard return and byte context in the desktop smoke

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions when leaving and revisiting a located byte from the keyboard, including a misidentified continuation or malformed sequence.

## Context

FS-111 and FS-112 have dedicated local Windows evidence. The tracked navigation smoke already selects the text of two identical-looking replacement characters, a Chinese message and a repeated frame. It also locates a character crossing a nominal boundary. This allows a keyboard round trip and exact byte checks on the existing evidence.

## In Scope

Extend the packaged navigation checks, portable negative tests and driver documentation. Verify real keyboard input, retained state and non-ASCII readouts against known fixture bytes.

## Out of Scope

Changes to the application, input fixtures, release materials, CI configuration, dependencies, simulated replacement or file operations. No new IPC interception or large fixtures.

## Dependencies

FS-110 through FS-112, the existing Windows navigation driver and both synthetic inputs.

## Technical Constraints

Keep both fixture hashes and all 89 prior checkpoints in order. Retain the CLI, isolated WebView2 profiles, error handling, locks and cleanup. Store only compact metadata in the report. No arbitrary pauses, script-driven focus transfer or simulated product replies for the new checks.

## Acceptance Criteria

- From the focused sample navigation button and the focused original with a confirmed selection, send Escape to return to the visible selected row. Use Ctrl+Enter on that row to reach the reader heading. Check actual input order, no activation clicks, the shortcut hint, session-local DOM identity, original scroll and the destination in the viewport and its list.
- Retain the selected minute and pattern, page, text or hex mode, sample and byte contents. Include both a non-ASCII selected byte and a scrolled repeated frame. Retain confirmed offsets, byte values, ranges and available endpoint actions across the round trip.
- On the Spring Boot fixture verify every located high byte against independent known sequence boundaries, including control characters, malformed bytes, a literal replacement and a shifted character. Verify visible feedback with a focused marker and exact text after returning to the heading. Reject stale feedback for ASCII and cleared positions.
- Portable tests must fail on incorrect or untrusted input, missing or obscured destinations, lost evidence and incorrect or hidden byte details. Detect the missing return on FS-110 and missing UTF-8 context on FS-111. Reproduce the successful sequence twice on FS-112.

## Test Cases

660×520, real keys from a disabled-but-focusable boundary button and a selected source, a backward selection across annotations, repeated text, truncated and literal replacement at adjacent offsets, and a nominal page boundary.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/selection.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/selection.cjs docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs113-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs113-nav-4
git diff --check
```

Compare both successful runs to FS-112. Run older executable controls in fresh directories and verify the specific failure, fixture integrity and cleanup. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Both syntax checks, both format checks, 34 portable tests and the diff check passed. After the final assertion edits the FS-112 Windows executable produced two identical sets of 95 checks. All 89 existing checks matched the previous report in order and content.
- Escape and Ctrl+Enter moved focus out and back from the sample navigation button, byte 306 in the message selection and byte 4,328 in a scrolled frame. All 14 distinct high-byte targets in the Spring Boot fixture matched their expected sequence labels.
- FS-110 passed the first 14 checks and failed when Escape was released on the original button. FS-111 passed 16 checks and failed on the absent UTF-8 detail at 306. Both returned code 1. All four runs retained both fixture hashes. All eight files could be opened exclusively and locked after exit.

## Expected Files

Navigation and selection helpers, navigation tests and README under docs/acceptance/desktop and this task.

## Risks

False positives from moving focus in the driver, reusing stale DOM state, an obscured label, or treating every rendered replacement as an invalid byte.

## Open Questions

None.

## Review Focus

Event identity, preserved coverage, independent fixture expectations, visibility, report content and failure cleanup.

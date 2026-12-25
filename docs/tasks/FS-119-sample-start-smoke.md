# FS-119: Verify local navigation from the reader heading to the sample start

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Detect keyboard and scroll regressions when resuming the current evidence and returning to the beginning of the first page.

## Context

The packaged smoke already reaches the reader heading from a page control and a selected frame. It checks a return from a different page, which cannot catch a disabled action deep inside page zero. Use the same fixture to verify local navigation with real desktop keys. Checking only the final scroll position could pass if a page were replaced or the action were always disabled.

## In Scope

Extend the existing Windows navigation run, portable negative tests and documentation. Reuse the current exact fixture and byte checks.

## Out of Scope

Application changes, new dependencies, large scans, edits to release materials, fixture changes, CI configuration, simulated responses or new IPC interception.

## Dependencies

FS-113 keyboard round trips, FS-114 explicit reader destinations and FS-118 local return.

## Technical Constraints

Keep all 95 prior checkpoints in order, both synthetic fixture hashes, isolated profiles and cleanup. No driver focus or scripted scroll during the Tab path or End. Use the existing bounded waits and real WebView2 input. Keep the report compact and free of raw content.

## Acceptance Criteria

- From the heading, press Tab twice and Enter to reach the existing source in text mode and the confirmed marker on the scrolled selection. Verify actual keys, destinations, button labels, activation, visible focus, retained source, pattern and scroll. Preserve the selected byte range and visible marker.
- Use End on the focused first text page to reach a real scroll limit. Check the availability of 回到样本 there and with a confirmed marker at the very first byte and scroll position zero. Activate it with Enter. Verify the same source and button, keyboard focus, cleared byte state, top alignment, disabled boundary and original scope, mode and content.
- Reject untrusted or reordered input, hidden or wrong destinations, changed evidence, a stationary scroll test, a stale marker or misleading boundary. Show specific failures on builds before FS-114 and before FS-118 and two successful runs on FS-118. Confirm both synthetic files remain intact and accessible after exit.

## Test Cases

Unmarked long text, real End, a confirmed byte at offset 207, nonzero scroll and repeated stack frame at offset 4328, held or extra events, missing action, stale hint, detached nodes and old executable controls.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/reader.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/reader.cjs docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs119-nav-1-b
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs119-nav-2-b
git diff --check
```

Run the driver against retained FS-113 and FS-117 executables in new directories and require the expected negative controls. Compare both positive reports with FS-118 and check hashes and exclusive access afterwards. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Syntax, both format checks, 37 portable driver tests and the diff check passed. On the FS-118 Windows executable both final runs produced the same 102 checks. All 95 previous records matched in order and content. The seven additions covered reader entry, End, local return in text, entry to the selected frame at 4,328, the marker at 207, its local removal and return to text.
- FS-113 exited with code 1 after 16 checks because the skip button was absent. FS-117 completed 17 checks, reached the end of a scrollable page and exited with code 1 because the sample return was disabled. Both failure reports matched the corresponding prefixes of the positive runs.
- All four checks used fresh WebView2 profiles and ran again after adding a check that focusing the footer button alone did not perform the return. The final output directories end in -b. Both fixture hashes matched on every run. All eight files could be opened exclusively, locked, released and locked again.

## Expected Files

Desktop navigation driver, local reader helper, portable tests, acceptance README and this task.

## Risks

Passing on a synthetic action, observing layout before scrolling settles, failing to notice a replaced page, losing an existing checkpoint or masking a stale byte.

## Open Questions

None.

## Review Focus

Genuine event sequence, visibility, independent expected bytes, measurement boundaries, portability, preservation of previous checks and resource cleanup.

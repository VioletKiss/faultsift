# FS-123: Compare a global sample minute with the selected minute in the reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Show how far a global sample's minute lies before or after the minute under investigation, without leaving the source.

## Context

A representative can be outside the selected minute or out of chronological order. When the timeline is above the viewport, the current mismatch label gives no indication of the selected minute or direction. Comparing the original log clock directly to the timeline can be misleading for explicit offsets and near a minute boundary.

## In Scope

Use the existing sample time panel to identify the selected minute and signed direction in words for a mismatch. Make the comparison available to keyboard users of the existing sample jump. Cover scope changes and both time axes.

## Out of Scope

Exact elapsed event times, durations without activity, per-minute evidence, changes to timeline queries, navigation, parsing, dependencies, progress polling or large-file benchmarks.

## Dependencies

FS-052 sample destinations, FS-064 original clock, FS-081 spacing between minute starts and FS-122 desktop smoke.

## Technical Constraints

Use only the selected bucket and the confirmed sample's existing minute target. Reuse integral minute formatting on the same timeline axis. Do not parse source bytes or displayed clocks, consult the machine timezone, use activity extrema or request additional data. Keep existing sample and context navigation, focus, scroll and 200 ms policy.

## Acceptance Criteria

- For a timed sample outside the selected minute, keep the mismatch and show the selected minute with its axis. State whether the sample minute is earlier or later and the exact difference in days, hours and minutes, omitting zero units. Keep the original clock and sample minute intact.
- Expose the visible comparison to the sample jump using its existing accessible name. Avoid an extra control. Preserve compact layouts, long dates, byte evidence and text and hex views.
- Never show a distance for a matching minute, a global scope or a sample without a known time. Clear stale hints and accessible references during loading, errors, retry or sample changes. Ignore late replies.
- Update against the current minute on adjacent steps, sample jumps and return to all time, including at zero. Do not reload the source or activity for this comparison.

## Test Cases

Sample on either side of the filter, reverse file order, local civil and UTC with a nonzero original offset, times on opposite sides of a minute boundary, day rollover, multi-day gaps, epoch, long dates, retained context page and marker, missing or retired sample and retry.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs123-nav-1
git diff --check
```

Repeat targeted frontend tests under America/Los_Angeles and Asia/Shanghai. Compare FS-122 and the new Windows WebView2 build on small synthetic logs at 660×520 and a wider size. Check the labels against known minute starts, action description, navigation and retained reader evidence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed, including 185 frontend tests, 39 driver tests and 106 packaged navigation checks. Four targeted cases passed in each requested timezone. Three exposed missing comparisons in the previous UI.

Windows WebView2 at 660×520 and 1280×768 ran 74 checks per build on a 20,691-byte Spring Modern log and a 20,269-byte Logback log. All 40 mismatches gained the expected visible comparison and accessible description. The two offset timestamps 2 ms apart straddled the epoch and their minute starts differed by one minute. Reverse file order and a civil gap of 2,932,896 days 23 hours 59 minutes were also exercised. All 26 checks with a marker retained file byte 10912 and scroll positions of 2300 or 1121 pixels. Page and highlight hashes, source requests and activity counts matched the baseline. A real response was delayed and a retryable error was simulated in the probe.

## Expected Files

Desktop investigation, related tests, styles if needed and this contract.

## Risks

Inverting the direction, interpreting the event clock as a bucket, mistaking zero for unavailable, a comparison that lingers on another page or exceeds compact width.

## Open Questions

None.

## Review Focus

Correct time axis, precision and direction, lifecycle, compact layouts, accessibility and source continuity.

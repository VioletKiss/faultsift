# FS-156: Keep the confirmed byte readout alongside the marker on resize

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the confirmed address, raw value, character details and selection feedback visible alongside a previously visible hexadecimal marker when a desktop window changes size.

## Context

FS-131 tracks the focused marker and FS-150 reserves room for its readout on a jump. Widening a 660×520 window to 1280×520 on FS-155 left byte 8399 at y=135 while the top of its readout moved from y=59 to y=-13. An invalid draft with a marked range and a sticky cancellation message can also leave the readout behind the banner. Following just the marker misses these cases. Always repeating a jump would change the reader's scroll position during ordinary browsing.

## In Scope

Track whether the focused marker and its readout were visible together before resize. Restore a clipped readout with the smallest window adjustment when possible. Reuse the marked reader sizing and positioning if the pair needs more space. Preserve existing standalone marker, row and annotation tracking.

## Out of Scope

Tracking arbitrary text, changing notice content, moving focus on background updates, request or selection changes, new controls, dependencies, release or large-log work.

## Dependencies

FS-112 byte details, FS-131 and FS-134 visibility tracking, FS-150 readout space, FS-153 annotation edges and verified FS-155.

## Technical Constraints

Use the current page and measured layout including the reserved sticky area. Bound measurements to the focused target and associated status. Reuse existing listeners and retire tracking with the current marker. No new polling, React state on resize, file reads, retained evidence, hex rebuilds or per-byte nodes.

## Acceptance Criteria

- When both were visible and the marker still fits after a size change, restore the full confirmed readout if space permits. Cover the first and last byte, a wrapped selection, both evidence notices, replacement progress and cancellation retry. Keep marker priority in a window too short for both.
- Leave the inner scroll alone when shifting the window suffices. Avoid intervening when both still fit, the user scrolled the readout away and the marker still fits, the user scrolled the marker away, selected text, moved focus or left the marked view. Ignore unchanged dimensions and distinguish scroll during reflow from earlier browsing.
- Keep marker-only recovery, row and annotation behavior, the same focused reader, current marked bytes, draft and error, selection metadata and command sequence. No additional reads.

## Test Cases

Repeated width and height changes, reflow across layout breakpoints, partial or complete clipping, manual scrolling of either viewport, a stale or cleared marker, an active selection, focus elsewhere, insufficient room and old marker-only tracking.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs156-nav-1
git diff --check
```

Compare the verified FS-155 desktop executable and the new build on small synthetic logs using an isolated Windows WebView. Check position and hit testing for the marker and readout, including a real window resize, a simulated replacement and failed cancellation, ordinary samples, offsets at page edges, mode changes and manual scrolling. Verify the text and command sequence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 298 frontend tests, 58 portable tests and 140 Windows navigation checkpoints. The previous implementation failed the three new cases for widening, sticky clearance and a constrained last row. All ten focused cases now pass.

At native window sizes, check a 38,543-byte Spring log at page [8399, 16591) with malformed UTF-8 and direction controls. Use the first, middle and final byte, a selection ending at the final byte of U+754C, and a rejected 00 draft with that selection. Include normal browsing, replacement progress and failed cancellation. Only replacement commands were simulated. At 520 px high, narrowing from 960 to 959 or widening from 660 to 1280 left 13 readouts obscured or outside the window on FS-155. Another nine lacked the reserved clearance. Include 1050×680 to 660×520 and height-only changes. All 60 comparisons now kept the marked byte and full readout visible with clearance. Six page-end cases adjusted the inner scroll. The other 16 corrections used the window alone. The page, confirmed values, selection, draft, errors, focus and single second-page request matched.

Separate WebView viewport runs checked 141 size steps with a wrapped readout, 30 positions including full and partial manual scrolling, focus loss and selected text, and 15 reader actions. The 30 control positions matched the baseline exactly. Another 152 checks on a 6,784-byte ordinary Spring log covered 137 resizes, two arrow moves, selection and text return. All 134 active positions retained both marker and readout. The same two commands fetched activity and source. Local comparison records are under `target/fs156probe` and `target/fs156control`.

## Expected Files

Desktop viewport helper, investigation reader, frontend regressions and this contract.

## Risks

Following the readout when the user intentionally left it, stale measurements across size changes, a one-pixel clip, moving an already readable marker unnecessarily or letting the readout displace the marker.

## Open Questions

None.

## Review Focus

Paired visibility before and after reflow, sticky clearance, focus and selection ownership, preservation of ordinary browsing and reuse of existing listener lifetimes.

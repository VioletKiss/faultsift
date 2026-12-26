# FS-130: Keep a marked byte in view when pattern activity arrives

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the reader's visible byte marker in place if the pattern activity panel above the source finishes loading after a byte jump.

## Context

Source and activity load independently. In a Windows run on FS-129 with the activity response held, locating the last byte scrolled the source to the bottom of the viewport. The activity panel then grew by 22 px. At 660×520 the marker's lower edge moved from 502 to 524 px, while the window and reader scroll offsets stayed fixed. The same clipping appeared at four other sizes.

## In Scope

Keep a fully visible marked byte in the focused reader anchored across the current activity read settling. Cover success, error, retries, focus and scroll ownership with tests and small Windows comparisons.

## Out of Scope

Moving keyboard focus, changing reader layout or controls, automatic retry, timeline and pattern behavior, other pending requests, new dependencies, large-file runs or releases.

## Dependencies

FS-066 byte navigation, FS-093 activity retry focus, FS-117 reader focus ownership and verified FS-129 activity endpoints.

## Technical Constraints

Use local component lifetime and actual layout. Avoid hard-coding heights, permanent extra space, timers, global listeners, ongoing layout polling and additional IPC. Preserve source scroll and focus. Do not preserve a coordinate from a previous marker or selection.

## Acceptance Criteria

- If the user is reading a visible byte marker when the activity summary or failure replaces its loading state, preserve its vertical screen position within one pixel where scrolling permits. Include the last byte of the file, different viewport sizes and a wrapping response. Do not double-correct browser scroll anchoring.
- Compensate only for the same marker in the same focused source. Do not scroll to recover a previously hidden or partly clipped marker, including after manual scrolling inside the reader, window scrolling or moving focus away. Respect space reserved for the replacement banner.
- Keep retry behavior, the current byte and sample, text mode, manual scroll position within the source, request counts and stale-reply isolation intact. No work on ordinary byte steps.

## Test Cases

Late success and transient error, recovery, a marker near the bottom and in the middle, no movement, leaving the source, moving the window or inner scroll, replacement banner, sample change and repeated byte steps.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs130-nav-2
git diff --check
```

Use a small real log and defer the activity response in an isolated Windows WebView2 test. Compare the preceding and updated builds at 660×520, 691×520 and larger sizes. Include deliberately moved scroll and focus, late failure and exact retained marker, source scroll and command sequence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 217 frontend tests, 41 driver tests and 113 Windows navigation checks. The last-byte, wrapping, failure and retry tests reproduced the missing correction on the preceding implementation.

With a 6,784-byte Spring log and 48 occupied minutes, defer the selected pattern's activity response, locate file offset 6783 in the hex reader and release the response. On FS-129 this moved the byte down 22 px and clipped it at 660×520, 691×520, 691×650, 900×556 and 1050×680. On the updated build its position stayed unchanged at each size.

In a separate 29-case comparison, 18 focused, visible markers moved by 22 to 88 px on the old build. Fourteen were clipped. All 18 retained their exact positions on both updated runs. The other 11 cases had no window adjustment on either version after moving focus or scrolling the marker partly or completely out of view. The source scroll offsets, hex tokens, sample and source hashes and 105 calls matched, including 54 activity and 51 source requests. The long counts and transient errors in these comparisons were simulated in the test window. Normal results were real.

## Expected Files

Desktop investigation view, focused frontend tests and this task.

## Risks

Undoing deliberate movement, double scrolling, retaining obsolete DOM references, changing retry ownership, reading layout on every byte step or persisting a temporary layout constraint.

## Open Questions

None.

## Review Focus

Correct before and after measurements, focus and visibility checks, scroll compensation under real layout, existing error handling and bounded work.

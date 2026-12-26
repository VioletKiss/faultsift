# FS-209: Keep a newly inspected byte readable when cancellation fails

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the current byte readout and marker visible together when cancelling a replacement from a newly inspected part of the old log produces a taller retry banner.

## Context

FS-164 protects a marker that was already visible when opening another log. FS-208 releases obsolete reservations when opening settles. A different marker or an initial jump during scanning can still be covered while a cancellation error is present. In the 660 × 520 pointer probe the readout spans y=83–117 and the sticky error extends over it.

## In Scope

Recognize a direct focus transfer from the focused source pane to Cancel during a replacement. Take a request-local measurement of a new visible marker and readout. Reuse existing fitting and focus safeguards on cancellation failure. Exercise both the original and updated marker paths.

## Out of Scope

Following an unfocused reader, previous pages or ordinary browsing, new jumps or shortcuts, additional host calls, changing polling or retry policy, release and performance work.

## Dependencies

Verified FS-208, FS-096 sticky feedback, FS-150 readout sizing, FS-164 original marker restoration and FS-205 edit preservation.

## Technical Constraints

Measure at the explicit focus transition and failure, never on each sample. No history, timers, observers, repeated reads or text copies. Keep a bounded target for the registered request. Never use a late reply to move a new session. Preserve keyboard retry, cancellation freeze, focus return and the 200 ms polling interval.

## Acceptance Criteria

- When a user jumps to a byte after opening starts and transfers focus from the source to Cancel, protect the previously visible readout if the cancellation error covers it. Preserve both the status and outlined marker at the end of the page when there is room. Preserve marker priority when there is too little room.
- Skip correction for an obscured or superseded marker, a selection, a later resize, deliberate scrolling, a different control or user focus elsewhere. Preserve the original FS-164 fit and restore path for unchanged pairs.
- Keep exact content, byte identity, range, command sequence, retry focus, stable progress and restoration of pane space. Avoid duplicate adjustments and additional evidence reads.

## Test Cases

New and changed markers, failure with a last-row byte, focus handoff, selected text, manual scroll, changing focus, uncancelled terminal state, repeated failure, keyboard retry, compact and taller windows.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs209-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs209-recovery-1
git diff --check
```

Use a small real evidence page in isolated Windows WebView2 runs with controlled replacement and cancellation replies. Compare geometry, pointer activation, hit tests, exact range, focus and commands. Replay original marker controls. Verify navigation records, file digests and exclusive access after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Both new positive scenarios reproduced the failure on FS-208. The final build passed all listed commands including 471 frontend tests, 97 portable checks, the release build, 180 Windows navigation observations identical to FS-208 and eight recovery checks over four profiles.

In a 38,543-byte local Spring fixture, inspect [16581, 16591) while a replacement is pending, move to the last byte and click Cancel with native pointer input. With controlled failure replies, FS-208 obscured the readout at 660, 691 and 960 px wide by 520 px high. In all three candidate runs it cleared the error and the final byte remained visible. At 660 px wide the readout moved from y=83–117 to y=139–173 with the marker at y=500–515.

The candidate also passed a second failed keyboard attempt without further movement, a 1280 × 768 control and three cases in which later scrolling, selecting text or editing a draft suppressed correction. No extra evidence calls. The original page and range stayed exact and progress samples did not move the pair. All eleven inputs retained their digests and passed exclusive locking after exit. The FS-164 replay also preserved the twenty original pairs and five text controls.

## Expected Files

Desktop shell and investigation, focused regression tests and this task.

## Risks

Losing the original pre-scan geometry, stale markers, incidental movement during a selection, repeated fitting on ordinary renders and focusing the wrong control.

## Open Questions

None.

## Review Focus

Direct transfer and current geometry, single request lifetime, cancellation retry, preserved user intent and zero new reads.

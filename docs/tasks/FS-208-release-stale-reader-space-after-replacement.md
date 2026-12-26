# FS-208: Release space reserved by byte jumps during replacement

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Return the full available hex pane to the investigator when replacement feedback disappears after a jump made while a different file was opening.

## Context

FS-150 reserves space above a marked pane for the readout and any sticky feedback. FS-164 can restore a previously visible marker on cancellation. A marker created or replaced during the scan is independent of that original measurement. Its height can stay constrained by feedback that no longer exists, including a taller retry alert. A normal-mode control at 660 × 520 has a 330 px pane. After inspecting the same selected text during a scan the old build leaves just 261 px, or 205 px after a jump with a cancellation error.

## In Scope

Release obsolete height constraints on an existing marked pane after file operations finish. Retain the live readout's own space. Cover cancellation, retry and failure while preserving the current keyboard destination and anchor ownership.

## Out of Scope

Changing where a user is taken on a new open, following a new marker while a cancellation error appears, changing selection behavior, new scroll observers, extra reads, recalculating on progress ticks, sampling, release and performance tests.

## Dependencies

Verified FS-207, FS-096 sticky replacement, FS-109 byte ranges, FS-150 pane sizing, FS-156 resize behavior and FS-164 original marker restoration.

## Technical Constraints

Use only the currently mounted source and its readout. Do not restore a superseded marker, source page, selection or focus. No unconditional scroll, simulated jumps, retained extra pages, timers, new listeners or dependencies. Keep ordinary unmarked and text layout and existing 200 ms polling.

## Acceptance Criteria

- In a compact window, a byte selected or changed during replacement no longer reserves height for absent progress or failure feedback after cancellation. Allow the same space as a fresh jump without a banner and keep the last byte and range readable on return.
- Retain the current marker, exact bytes, draft, keyboard behavior and request sequence. Preserve original FS-164 restoration, respect manual scrolling and other focus, and retain failure actions when replacement fails. Leave no stale constraints when returning to text.
- Do not shorten a normal-height control, reposition on progress ticks or perform another byte jump or read to release the space.

## Test Cases

Ctrl+Enter on a selection in the prior log during replacement, last byte, an explicit reveal after cancellation fails, cancellation with a changed marker, open failure, focus elsewhere, normal height, text and unmarked controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs208-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs208-recovery-2
git diff --check
```

Compare compact and taller Windows WebView2 runs on real small evidence pages with controlled replacement replies. Check the marked byte, range, actual height, hit testing, focus and request counts. Verify unchanged navigation records, digests and exclusive file access after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed including 463 frontend tests, 97 portable tests, the release build, 180 unchanged Windows navigation observations and eight recovery checks. Three new cases failed on FS-207 and the unmarked control passed. The first fix restored the height but native focus hid the readout above the viewport at 660 × 520. Reserving the measured readout margin for native focus without a replacement banner corrected that case.

On a 38,543-byte Spring log with malformed UTF-8, direction controls and U+754C at the end of the second page, select [16581, 16591) on the second page during a controlled replacement. Use Ctrl+Enter and move to the last byte. Compare the same jump without progress. Six compact baseline cases left the pane at 205, 261 or 271 px. At 1280 × 768 the height stayed at 330 px but the stored clearance was stale.

The seven candidate keyboard runs and four additional pointer runs all returned to the 330 px control and the correct clearance. The complete hex page, selection, byte and calls matched. When focus returned to the reader the readout and marker passed hit testing. A distinct input draft and open error retained their own focus. Progress samples did not move the pair. All 18 inputs retained their digests and allowed exclusive locking after exit.

A separate replay of the FS-164 probe preserved all 20 existing marked pairs through scan, failed cancellation, retry and return, plus five text controls. If a new marker is created during the scan, the taller cancellation error can still cover its readout while displayed. This task releases the reservation when the operation ends.

## Expected Files

Desktop investigation layout, frontend regression tests and this contract.

## Risks

Overriding previous restoration, restoring the wrong marker, scrolling away from evidence on expansion, stealing focus from a retry action or resizing on every progress sample.

## Open Questions

None.

## Review Focus

Reservation lifetime, measurement timing and ownership, compact page-end geometry and no additional IPC.

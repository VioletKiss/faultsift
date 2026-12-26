# FS-154: Keep inspected evidence in place when pattern activity arrives

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the inspected class, Logger or message edge at the same position in the window when the activity summary above the reader finishes loading.

## Context

Source and activity reads are independent. On FS-153 in a 660×520 window a real Logback activity response moved the end of the selected Logger from y 512 to 534, outside the viewport. A retry notice also pushed it out. FS-130 already accounts for the actual movement of a byte marker. Reserving a guessed fixed height would waste space and miss wrapped counts. A measurement at jump time could undo intervening manual scrolling.

## In Scope

Use the current explicit annotation jump and measure its visible fragment just before and after activity success or error. Apply any remaining vertical difference to the window. Test both rendering modes, ownership and recovery.

## Out of Scope

General scroll restoration, following arbitrary text or a selection, altering reader controls, new listeners, IPC, file processing, new dependencies, large-file measurements or release changes.

## Dependencies

FS-093 retry focus, FS-117 source ownership, FS-130 byte anchors and the verified FS-153 annotation tracking.

## Technical Constraints

Reuse the pending activity transition and current reader. Keep a single annotated target, no retained pages or request history. Measure only on the relevant transition, with no polling, no reads on each render and no new source requests. Preserve byte and resize behavior.

## Acceptance Criteria

- After an explicit first-sample jump, a fully visible class or header edge stays within one pixel of its vertical position as the activity response arrives, where window scrolling permits. Include success, retryable error and a jump during retry. Keep the current inner scroll, focus, original bytes and sample.
- Measure the actual requested end of wrapped content. Retain any manual scroll that still leaves it visible. Respect the sticky notice. Skip compensation if even part of that edge is already obscured, a selection is active, focus has left or the page, sample, mode or target was retired. Ordinary reading and refocusing do not reactivate an old jump.
- Avoid double correction when the browser already holds the position. Preserve existing byte anchoring, request sequences, resize and navigation behavior.

## Test Cases

Late summary, wrapping counts, failure and retry, Logger and message, direct and split exception class actions, text and hex, visible and clipped fragments, inner and outer scrolling, selection, other focus, refocus, earlier jumps and existing byte markers.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs154-nav-1
git diff --check
```

Hold real pattern activity responses in a small packaged Windows comparison and release after an explicit jump. Compare actual field and class text, position, visibility, focus, scope, calls and inner scroll against the previous build. Replay the byte anchor and resize regressions. Require independent review and Windows, Ubuntu and frontend CI on the exact pushed commit.

## Local Evidence

All listed commands passed. Three new frontend cases reproduced the missing correction on FS-153. The final build passed 288 frontend tests, 53 portable checks and 136 Windows navigation checkpoints.

- On Windows, hold real activity results until a class jump from Last to First finishes in the second minute of a 62,000-byte Spring Boot Modern log. At 660×520, 691×520 and 1050×680, compare the primary and split deepest cause, both ends, in text and hex. On FS-153 all 24 successful responses moved the target by 22 pixels and all 24 simulated retryable errors moved it by 25 pixels. All 24 final characters were clipped. Every position stayed visible with zero movement in the new build. Focus, source bytes, scope, inner scroll and all 381 calls matched, including 191 source pages. The initial local driver was corrected to wait for the scoped result rows.
- A 25,853-byte Logback input included multibyte Logger and message edges. All 32 active positions previously moved by 22 to 55 pixels and 18 were clipped. None moved or clipped after the change. The 14 control cases included inner and window scrolling, partial visibility, selection, blur, refocus and ordinary browsing. Both builds used 186 calls. Long counts and failures were simulated. Normal and retried successes used the real results.
- The same executable passed 29 byte activity checks with 105 calls, 96 class resize checks, 116 header resize checks, 77 byte resize checks and 32 listener checks.

## Expected Files

Desktop investigation view, targeted tests and this task.

## Risks

A stale target moving the window, measuring the wrong wrap, hidden selection or duplicate scroll correction.

## Open Questions

None.

## Review Focus

Current edge identity, transition timing, ownership, manual movement, visibility, bounded work and unchanged request behavior.

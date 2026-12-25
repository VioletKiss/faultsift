# FS-096: Keep replacement progress accessible in the previous investigation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let users monitor and cancel a replacement scan while reading the previous log, including on a compact desktop.

## Context

The current registered request owns progress and FS-074 can reveal Cancel on registration. Returning to evidence below the fold scrolls both progress and cancellation out of sight. Moving focus back to the banner at every sample would interrupt the investigation. Keep one progress surface and account for its height when revealing evidence and keyboard controls.

## In Scope

Replacement-specific progress presentation, cancellation and retry visibility, scrolling and focus coexistence, targeted tests and small Windows verification.

## Out of Scope

New controls, new keyboard shortcuts, changed IPC or permissions, ETA, changes to analysis or polling, large-file measurements and redesigning the workspace.

## Dependencies

Continue FS-095. Preserve FS-042 progress semantics, FS-044 recovery, FS-074 focus ownership and FS-095 keyboard safeguards.

## Technical Constraints

Keep the existing 200 ms delay, serial sampling and authoritative open result. No new query, timer, scroll listener, duplicate progress component or work proportional to file size. No new dependencies. Keep the original document and its selected reader mounted. Do not disturb initial open behavior.

## Acceptance Criteria

- During replacement, keep the registered phase, exact counts and Cancel visible when navigating down to the previous log. Distinguish the new operation from the retained log.
- Keep stopping feedback, disabled state, frozen bytes and a cancellation failure message with explicit retry reachable at the same scroll position. Wide counts and the failure state fit the supported compact widths.
- Preserve native keyboard operation and visibility for deliberate focus jumps into the existing investigation. Avoid covering focused controls or the revealed byte marker. Do not repeatedly move focus or scroll on progress ticks.
- Remove the replacement presentation when the operation settles. Preserve the old selection and source on cancellation and retain the normal terminal focus and error behavior.

## Test Cases

First open versus replacement, small and very large counters, preparation, scanning, finalization, failed cancellation and retry, deliberate navigation and scrolling while a request is pending, retained source, stale replies and successful replacement.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs096-nav-3
git diff --check
```

Use isolated Windows WebView2 sessions with small synthetic data at 660 × 520 and 691 × 650. Compare old and new visibility while reading evidence. Gate replacement and progress replies only inside the test document, check the real reader and cancellation controls, and verify the existing picker and navigation paths. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

All 134 frontend tests and 18 driver tests passed. On FS-095 the progress banner ended 1,030 and 640 pixels above the window when navigating to byte 206 in the standard fixture at the two compact sizes. An initial sticky version still scrolled the old page when focusing Cancel. Preventing that focus scroll on replacement registration and cancellation failure kept the original control and marker in place.

The final Windows build passed 17 checks each at 660 × 520, 691 × 650, 960 × 768 and 1280 × 768. The initial open used the real picker. Replacement replies were simulated, including counters near the unsigned 64-bit limit and a cancellation failure. After three more samples, cancellation, its failure and finalization, the active byte remained at the same screen coordinate. Each compact size also passed 49 focus checks with reverse Tab navigation and 14 real picker checks. The standard 50 navigation checks passed.

## Expected Files

Desktop progress and app shell, associated style and tests, this task.

## Risks

Blocking an underlying control, shifting evidence during polling, stale scroll offsets, cancellation focus theft, resizing or wrapping at narrow widths and showing feedback after completion.

## Open Questions

None.

## Review Focus

Visible evidence and controls throughout the operation, scroll stability, keyboard continuity, request identity and bounded work.

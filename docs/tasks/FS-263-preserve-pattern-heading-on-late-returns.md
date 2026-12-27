# FS-263: Preserve the pattern heading on late returns

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a reader's position after they leave a pending pattern return or retry and come back to the heading with Escape.

## Context

FS-178 cancels the original focus transfer on departure. The pattern panel can still scroll the window to a late selected row because the heading happens to have focus again. The page turn already handles deliberate transfers. A separate focus ticket would duplicate that state.

## In Scope

Keep the selected pattern aligned within its own list. Leave window reveals to the active return, retry or deliberate navigation. Cover focus re-entry, uninterrupted returns and retained evidence.

## Out of Scope

Native scroll anchoring, reader or timeline focus policy, keyboard shortcuts, query handling, ranking, dependencies, releases or large logs.

## Dependencies

FS-065 reader return, FS-178 whole-file entry, FS-249 leader focus and verified FS-262.

## Technical Constraints

Use the current controls and layout effects without waiting timers, new focus state, listeners or extra reads. Preserve 200 ms progress.

## Acceptance Criteria

- After leaving a pending return and coming back to the pattern heading, keep heading focus. Avoid a window reveal of the late selected row. Do the same after retry of a whole-file or scoped page. Keep late failures local.
- Keep the selected pattern internally visible as the only list tab stop. Retain its original evidence and sample mode. An uninterrupted return or retry must still reveal and focus the selected row, and a direct return from the reader must still work.
- Preserve ordinary navigation, peak and frequency jumps, scope changes and request sequences.

## Test Cases

Late success, failure and retry, Escape re-entry, selected row at the end of a page, normal focus transfer and later deliberate return.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs263-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs263-recovery-1
git diff --check
```

Compare real delayed responses in Windows with the FS-178 frequency fixture. Inspect heading and row coordinates, scrolling calls, keyboard focus, selected evidence and request counts. Check executable and input hashes, exclusive locks, independent review and exact-commit CI.

## Local Evidence

The extended focus tests failed on FS-262 for all three late successes (return, retry and scoped retry). Each requested a reveal after Escape returned focus to the heading. All eight cases passed with the fix, including late errors, a deliberate second Escape, the list tab stop, local alignment, hex evidence and page requests.

Compared two Windows builds using the same 11,544-byte log, last sample in hex and whole-file entry 40 of 43. Held the actual page response, left the heading for the reader, used Escape and placed the heading as close as possible to y=400. For direct and retried returns the old heading moved up 153 CSS pixels at 660×520 and 18 at 691×520. At 1280×768 the old direct return requested a reveal without moving the window. The candidate requested none in those five cases. Focus, heading coordinates and window scroll stayed fixed. The selected row was aligned inside the list. A second deliberate Escape from the reader exposed and focused that row in all five.

Two late failures preserved the heading and offered retry. Three uninterrupted transfers still exposed and focused the row. All ten pairs retained the sample and source, with matching request sequences. Checked both executable hashes, input hashes and exclusive locks.

The listed commands passed, including 639 frontend tests, 125 portable checks, 207 Windows navigation checks and eight recovery checks. Matched navigation records and verified the eight inputs and locks in each run.

## Expected Files

Desktop investigation, App tests and this contract.

## Risks

Removing a deliberate transfer, disturbing timeline reveals, or equating browser anchoring with a requested scroll.

## Open Questions

None.

## Review Focus

Departure and re-entry, list-only alignment, visible deliberate handoffs and no change to retained evidence.

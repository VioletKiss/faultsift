# FS-265: Respect scrolling during frequency jumps

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Let an investigator keep reading the timeline after scrolling away from a pending jump to the most frequent pattern.

## Context

FS-249 protects heading re-entry. Scrolling alone can leave keyboard focus on the pattern heading while it moves outside the visible window. Both the successful selection and a late failure can then pull the window back. Checking only final visibility would also suppress deliberate actions from a visible control whose heading was already hidden.

## In Scope

Respect a previously visible heading scrolling fully out of view during a cross-page frequency jump or its retry. Keep selection, list alignment and evidence independent from the focus handoff.

## Out of Scope

Ordinary paging, numeric jumps, reader returns, ranking, data validation, native scroll anchoring, new keyboard shortcuts, dependencies, large logs or releases.

## Dependencies

FS-061 and FS-176 frequency jumps, FS-124 failure focus, FS-227 and FS-228 visible keyboard and pointer waits, FS-249 re-entry, FS-257 banner visibility and verified FS-264.

## Technical Constraints

Use the existing pending navigation and live viewport including replacement progress. No timers, listeners, polling, extra requests or retained pages. Preserve 200 ms progress.

## Acceptance Criteria

- If the focused heading was visible while waiting and becomes completely hidden before delivery, leave focus there and do not scroll the window to the row or failure. Apply to whole-file and minute frequency jumps, initial and retried attempts. Honor full coverage by replacement progress.
- On success still select and align the requested pattern in the list, with one tab stop and the usual evidence and activity. Leave failure recovery available. A new deliberate retry can transfer focus. Repeating a successful jump focuses the row without new reads.
- Preserve partially visible targets, actions with the heading already outside the window, same-page actions, departure and re-entry, supersession and existing pager behavior.

## Test Cases

Delayed success and failure, repeated retry, keyboard and pointer actions, edge exposure, sticky progress, offscreen start, explicit repeat and unchanged request sequences.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs265-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs265-recovery-1
git diff --check
```

Hold real Windows page replies from a small multi-page log. Scroll without moving focus. Compare old and new focus, heading and row geometry, window reveals, evidence, exact requests and recovery. Verify executable and input hashes, exclusive locks, independent review and exact-commit CI.

## Local Evidence

Four of seven new tests failed on FS-264. All seven now pass, including a heading at the bottom of the progress banner, a one-pixel exposure and an initially hidden heading. All listed commands passed with 648 frontend tests, 125 portable checks, 207 Windows navigation records identical to FS-264 and eight recovery checks. Verified executable and fixture hashes and exclusive locks on all 16 navigation inputs.

Compared FS-264 (2fe9138f) and FS-265 (10e45b46) in seven Windows pairs with a 33,906-byte Spring fixture. Use 49 groups at 00:00, another 48 occupied minutes and one invalid timestamp. Pattern 40 occurs three times at 00:00 and four times overall. Hold the real second pattern page for each scope. At widths 660, 691 and 960 by height 520 use keyboard or pointer actions and include a pending replacement. Position the heading eight pixels beyond the window or banner, then release the response or supply a retryable failure. Repeat on a retry.

FS-264 redirected focus on all 32 hidden headings and called scrollIntoView. At 660 pixels wide it scrolled 281 pixels on success and 135 on failure. FS-265 kept focus and window position in all 32 with no reveal call. Both builds completed 18 visible transfers including 12 with only two pixels exposed and all 22 fresh recoveries. Each success aligned the selected row inside the list and kept one tab stop. Repetition focused the same row with no new reads. Investigation command sequences matched across builds.

In two additional pairs the heading was already hidden when the pointer clicked the visible retry button. All eight transfers in each build reached the row or the new error as expected. All 18 comparison inputs passed hash and exclusive lock checks.

## Expected Files

Desktop investigation, App tests and this task.

## Risks

Confusing a hidden starting heading with a later departure, losing a legitimate retry or internal list alignment, transferring focus twice or disrupting unrelated result turns.

## Open Questions

None.

## Review Focus

Per-attempt visibility, transfer ownership on error and selection, partial visibility, explicit retries, stable evidence and no new reads.

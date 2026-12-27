# FS-228: Keep pointer page feedback in view

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Show the loading text while a visible timeline or pattern page button is waiting for a reply without scrolling back to the panel heading.

## Context

FS-223 and FS-227 reveal keyboard focus. Pointer users keep the same window position. At 691 × 520 the pattern loading text after a pointer turn occupied y=−67 to −48. A longer retry explanation also put the next loading text partly behind sticky progress. Scrolling to the heading would pull the user away from the clicked area. Use the space in the panel while its results are away.

## In Scope

The existing pending status during pointer Next, Previous and Retry on timeline and pattern pages. Test the visible text itself and preserve keyboard behavior.

## Out of Scope

Changing page destinations, other panels, retry policy, focus targets, loading strings, global shortcuts, IPC, dependencies, releases and large-file tests.

## Dependencies

Verified FS-227, FS-076 panel height and focus, FS-096 progress, FS-124 manual retry destinations and FS-223 keyboard turns.

## Technical Constraints

Keep one accessible status and no stale rows. Use panel-local layout. No timer, scroll handler, cached responses, extra commands, programmatic scrolling on pointer activation or changes to 200 ms polling. Keep the footer and detail actions reachable. Remove the temporary presentation on settlement, failure, supersession or retirement even after a focus move.

## Acceptance Criteria

- With the pager or retry button visible near the upper edge, keep the current loading words visible within the panel at compact and side-by-side widths, including under sticky scan progress. Preserve the existing heading focus and keyboard reveal behavior.
- Respect deliberate focus changes and keep the page, request sequence, retry and selection behavior unchanged. No blank permanent reservation, extra query, duplicate notice or horizontal overflow.
- After success keep the current direction, boundary range or restored entry. Another temporary failure gives the normal retry action.

## Test Cases

Mouse turns in both directions, manual retry after a direct page jump, repeated failure, previously visible text, lower and upper viewport edges, keyboard controls, moved focus and late responses.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs228-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs228-recovery-2
git diff --check
```

Compare FS-227 and the candidate in Windows WebView2. Use the 49-minute and 49-pattern fixture. Hold real responses and check mouse and keyboard input, text range bounds, hit tests, window scrolling, retry and final destinations. Inspect hashes and locks after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed. Eight pointer cases failed against FS-227 and four keyboard controls passed. All twelve passed after the change. The full suites included 507 frontend and 107 portable navigation tests. Windows executable SHA-256 `234578034F827C05DEB12C5F36E1582F8329EE784F2B1550595D94A0CDE569B6` matched all 193 prior navigation observations and seven fixture digests and passed eight recovery checks across four profiles.

Eight paired runs in Windows WebView2 used the 27,939-byte fixture at widths 660, 691 and 960 px, height 520 px. Hold actual page replies in each list. Use Next twice and Previous twice, or enter pages 2 and 1 with temporary failures on the first two responses and explicit retries. Include a wrapped error, edges and controlled replacement progress. Measure each pending text range and hit-test the top, middle and bottom of its line.

Across 48 pointer waits, obscured lines fell from 12 to zero. The 691 px pattern line moved from y=−67…−48 to 15…34 on a page turn and from y=68…87 to 98…117 on a retry with sticky progress. Window scroll changes between activation and waiting fell from 28 to zero. An intermediate build still shifted the timeline by 41 px in four turns. Excluding only the waiting panel from scroll anchoring removed that movement. Focused headings can remain offscreen after pointer input. At 660 px the top padding of the notice could be under the progress bar while its text remained visible.

All 16 keyboard waits kept visible text, the existing reveal and identical scroll positions. Request sequences, focus destinations, row counts, page ranges and first rows matched across builds. All sixteen probe inputs retained their hashes and allowed exclusive locks after exit. These small fixtures do not measure large-log performance.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Covering other controls, intercepting clicks, moving the other panel, stale geometry or changing keyboard destinations.

## Open Questions

None.

## Review Focus

Panel and request lifetime, native scroll positions, complete visible text, feedback after a second failure and absence of automatic reads.

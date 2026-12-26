# FS-219: Keep source loading feedback next to the page controls

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Show that the requested evidence is loading when an investigator turns a page from the bottom of a compact window.

## Context

FS-056 reserves the old reader height so the focused pager stays in place during a read. The single loading notice starts at the top of that reservation. At 691 × 520 on FS-218, Previous can leave the button at y=469–498 and the status at y=−44 to 5. A replacement banner can cover the entire notice. Waiting then looks like a blank page.

## In Scope

Position the current source loading notice immediately before the pager within the reserved height. Expose the pending state of the source navigation region without hiding the status announcement. Verify next, previous and return to sample during delayed reads, failure, recovery and replacement.

## Out of Scope

Changing page sizes, request or retry policy, destinations, ordinary focus transfer, sample choice, status text, other panels, IPC, new timers, loading animations, dependencies, large logs or release work.

## Dependencies

Verified FS-218, FS-056 stable pagination, FS-075 and FS-117 retry focus, FS-096 sticky replacement progress, FS-100 previous page and FS-118 local sample return.

## Technical Constraints

Reuse the current bounded reader and single notice. Prefer layout within reserved space over scrolling on response. Do not retain the old bytes on screen, add page copies, listeners or extra requests. Preserve the existing reader layout once data is available. Keep loading distinct from an error and leave manual retries under user control.

## Acceptance Criteria

- With the pager at the foot of a compact window, the whole pending notice is visible above the buttons, including below sticky replacement feedback. Keep the originating direction or sample return button focused and in place. Repeated activation during a read issues no extra request.
- Mark the navigation region busy while reading. Keep one loading status outside that busy region. Retire both the pending presentation and busy state on success or failure. Show the existing error and offer manual retry on transient failure.
- Preserve mode, current sample, evidence, next-page start, previous-page end and local return semantics. Do not move focus back after the user moves away or supersedes the read. No additional reads or changes to the 200 ms interval.

## Test Cases

Text and marked hex pages, compact and split widths, controlled replacement, consecutive turns, home, initial and explicit retry loading, failure, supersession, moved focus and existing reader navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs219-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs219-recovery-2
git diff --check
```

Compare both axes of Windows bounds, hit tests, focus, exact bytes, request sequence and scroll positions while holding real source responses. Include a transient failure and recovery. Verify fixture digests, exclusive release, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Two focused tests first exposed the missing busy state. All listed commands passed, including 491 frontend tests, 103 portable checks, a locked release build, all 187 Windows navigation observations unchanged from FS-218 and eight recovery checks.

Five Windows comparisons held real page replies for a 24,897-byte Spring sample in text or hex at widths 660, 691 and 960 px, height 520 px. Two included replacement progress. Out of 30 pager waits, 27 status blocks were clipped or obscured before and zero afterwards. At 691 px in text, Previous moved the notice from y=−44 to 5 to y=431–480. On the candidate the button stayed at y=487–516 through the wait. All candidate notices were fully visible and hit-tested. Independent review identified a gap in the original vertical checks. Across all five baseline runs, Home moved left by 71–117 px when the segment and tail controls disappeared. A regression test failed before adding empty, non-interactive slots. On the corrected build the focused button retained all four edges on entry into every wait, including Home at x=380–448 (691 px) and x=556–624 (960 px). After arrival, content may still change the vertical position. Focus and visibility were preserved. Next, Previous, Next, Home, Next with injected failure, manual retry and Previous with focus moved to the sample selector requested exactly pages 1, 0, 1, 0, 1, 1 and 0 of First. Extra Enter during paging made no requests. Original bytes, highlights, mode and scroll endpoints agreed.

Two more pairs used a 47,220-byte variant with a repeated sample. Both switched to Last before the reply to Next arrived. The notice followed the new request near the reader heading, a late failure from First did not interrupt it, and Last retained focus and exact bytes. All fourteen files retained their digests and allowed exclusive locking on exit.

## Expected Files

Desktop reader, stylesheet, focused frontend tests and this task.

## Risks

Moving controls during the wait, clipping behind a banner, leaving the reader busy after an error or changing the previous-page position.

## Open Questions

None.

## Review Focus

Layout during the pending interval and cleanup on settlement, control stability, one live status, correct recovery and query counts.

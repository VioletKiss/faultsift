# FS-272: Respect scrolling during minute lookups

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Avoid pulling the window back to the timeline if the investigator has scrolled away from an exact minute lookup before it resolves.

## Context

FS-216 checks scrolling while showing progress, gaps and failures. FS-257 checks the later timeline page handoff. Between them a matching locate_minute reply can reveal a row or heading unconditionally. Discarding the hit would silently drop a submitted scope change. A scroll offset comparison alone would also suppress ordinary navigation when the field remains visible.

## In Scope

Apply the existing scroll and viewport checks to the exact result, including lookup retry. Preserve the selection independently from the request to reveal it.

## Out of Scope

Changing the time parser, lookup contract, gap choices, page retry behavior, native scroll anchoring and layout changes from removing old evidence, new shortcuts, dependencies, large logs and release work.

## Dependencies

FS-062 minute locator, FS-180 focus, FS-216 loading feedback, FS-257 visible controls and verified FS-271.

## Technical Constraints

Reuse the post-loading scroll position, actual replacement banner and bounded page selection. Do not add timers, listeners, retained results, extra reads or IPC. Keep 200 ms progress sampling.

## Acceptance Criteria

- If the window scrolled since the loading adjustment and the minute field is fully hidden at the exact reply, avoid a window reveal or a later focus transfer to the row or retry. Include a field under progress and a retried lookup.
- For the current minute, retain the focused field and original evidence without another page read. For a new minute, keep a usable focus on the timeline heading as the field unmounts. Select and align the target in its list, refresh the scope and preserve direct page access. Leave a failed page available for explicit retry.
- With no intervening scroll or even partial field visibility, preserve normal focus and reveal. Keep explicit gap choices, edits, Escape, obsolete lookups, other controls and the existing second-stage checks intact.

## Test Cases

Repeated minute with selected evidence, another minute on this page or a different page, temporary lookup and page failures, explicit retry, partial and full occlusion, loading adjustment and foreground controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs272-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs272-recovery-1
git diff --check
```

Compare Windows builds with small Spring logs. Delay the real first lookup reply and scroll the minute field offscreen without blurring it. Check the selected minute, evidence reuse, focus, automatic reveal calls and query counts. Include visible controls and replacement progress. Verify executable and input hashes, exclusive locks, independent review and exact-commit CI.

## Local Evidence

All listed commands passed, including 674 frontend tests, 127 portable checks, 209 Windows navigation records identical to FS-271 and eight recovery checks. Five of the seven new tests failed on the previous implementation. All seven passed after the fix, including a hidden field with a visible heading through a page failure and a deliberate retry.

Compared FS-271 (77e2bb09) and FS-272 (69c02cc5) on the same 24,897-byte Spring input with 23 occupied minutes. Use 660, 691 and 960 by 520 with and without simulated replacement progress, including a failed cancellation at 960. Hold each real locate_minute reply. For 00:00 scroll to the original marker at 5403 or, during a retried lookup, move the field just above the visible edge. Also hide the field when moving to 00:15 on the current page and 00:24 on page two.

FS-271 focused the row and requested window reveals on all 24 hidden fields. In the six reader cases the marker went below the window every time. FS-272 made no reveal on the 24 deliveries. It kept the existing field and evidence on repetition. All six reader cases retained the exact screen position of the marker and the inner scroll. Window scroll adjusted by 21 pixels with removal of the loading message. For new minutes the heading held focus and the correct row was selected and aligned. Native layout and scroll positions can still change when the old evidence disappears.

All twelve visible and partially visible controls still reached the focused row. Investigation commands matched in each pair, with seven lookup attempts, no new page reads on repetition and a single timeline request for page two. Confirmed executable identities and input hashes and exclusive locks on twelve comparison and sixteen navigation inputs.

## Expected Files

Desktop minute locator, investigation, viewport helper, App tests and this task.

## Risks

Silently dropping a destination, losing keyboard focus on remount, changing unrelated peak or gap navigation, or mistaking the initial progress adjustment for manual scrolling.

## Open Questions

None.

## Review Focus

Separation of lookup and page handoffs, repeated exact hit with evidence, scope changes and fresh manual recovery.

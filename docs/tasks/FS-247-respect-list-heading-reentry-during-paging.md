# FS-247: Respect list heading re-entry during paging

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Respect an investigator who leaves a pending list heading and deliberately returns to it before the page arrives.

## Context

In FS-246 a delayed next page moved focus to the arrow and scrolled the timeline 189 pixels after Tab and a click back on the heading. A failure similarly redirected focus to Retry. Checking the active element at delivery cannot distinguish the new focus from uninterrupted paging. Deleting the whole turn on blur would lose the reserved panel height cleanup and the original direction on retry.

## In Scope

Retire the pending pager's focus transfer on departure. Cover both list arrows, their manual retries and the shared failure transfer for a direct page jump. Keep layout cleanup and explicit recovery independent of focus.

## Out of Scope

Changing ordinary consecutive turns, minute location or frequency row selection, source return, data contracts, sampling, dependencies, large logs and release work.

## Dependencies

FS-076 directional paging, FS-089 list recovery, FS-178 entry ownership, FS-235 peak navigation and verified FS-246.

## Technical Constraints

Use the existing page, scope and pending turn lifetime. Keep pointer waiting feedback and keyboard positioning. No new React state, timers, listeners, commands or requests. Keep the 200 ms progress interval.

## Acceptance Criteria

- Leaving the heading and returning during a page turn or its retry keeps the new focus through success and retryable failure. Do not reveal the old arrow, range or retry action. Keep the returned data or alert available.
- Clear reserved height and temporary waiting layout even when focus moved. Preserve direct jump failure recovery and stale scope and session behavior.
- A fresh manual retry after a failure can restore the original direction or edge range if focus stays. Preserve ordinary continuous navigation and request counts.

## Test Cases

Both pagers, next and previous, mid-list and boundary success, late failure, re-entry during retry, direct jump failure, pointer and keyboard, supersession and an uninterrupted retry.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs247-nav-2
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs247-nav-3
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs247-recovery-1
git diff --check
```

Hold real timeline and pattern page responses in isolated Windows profiles with the 49-minute Spring fixture. Exercise Tab and mouse return to the heading before success or error. Compare FS-246 and candidate focus, geometry, paging calls, recovery and cleanup in compact and split windows. Check input hashes and exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Nine new tests reproduced the problem on FS-246. All 18 focused cases, 549 frontend tests, 116 portable checks and eight recovery checks passed on FS-247. Both listed Windows navigation runs matched all 203 observations from FS-246.

An earlier navigation run (fs247-nav-1) saw draft 357 immediately after dispatching Escape in the byte editor after 33 matching observations. The driver reads that value without confirming key delivery. Neither full rerun changed the executable, driver or assertions. Isolated input checks on both builds, 400 direct edits and 600 edits of the middle digit per build, always observed the release and cleared value. The initial discrepancy remains unexplained. All seven fixture hashes and exclusive locks passed for each of the three navigation runs.

Six Windows paging pairs compared FS-246 (d4e52da5) and FS-247 (dbed81e3) with the same 27,939-byte Spring log. At 660, 691 and 960 pixels wide by 520 high, use both keyboard and pointer paging, Tab away, then click the heading before the held reply. All 48 re-entries on arrow turns and retries lost focus on FS-246. Two additional pairs at 660 and 960 covered direct jumps, where four of eight re-entries lost focus. FS-247 retained visible heading focus on all 56. In one compact pattern failure the heading shifted four pixels on layout change. All 28 uninterrupted recovery checks matched, including a fresh retry restoring the forward direction. The page requests, ranges, first rows, cleanup, 16 hashes and exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests and this task.

## Risks

Discarding a pending direction too early, retaining stale layout, moving focus on a late result or suppressing the next deliberate retry.

## Open Questions

None.

## Review Focus

Per-attempt focus ownership, cleanup, scope identity and unchanged uninterrupted paging.

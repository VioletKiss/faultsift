# FS-249: Preserve heading focus on late frequency jumps

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the investigator's new reading position when a highest-frequency pattern arrives after they leave and return to the patterns heading.

## Context

FS-247 covers pager focus. The frequency action selects its row after that page arrives in a separate layout effect. In 20 Windows cases on FS-248, leaving and clicking the heading again let a late leader take focus. Discarding the whole target on blur would also discard the requested pattern, its identity checks and evidence.

## In Scope

Separate the lifetime of the requested frequency selection from its permission to move focus. Cover the initial cross-page jump and a manual retry in whole-file and minute views.

## Out of Scope

New navigation, ranking or ordering, different data validation, pager destinations, changes to the reader, dependencies, large-file tests and release work.

## Dependencies

FS-061 scoped leaders, FS-176 whole-file leaders, FS-247 paging and verified FS-248.

## Technical Constraints

Use the existing pending target and focus lifecycle. Align a late selected row inside its list without scrolling the document to it on heading re-entry. No retained raw data, new React state, listeners, timers, IPC or dependency changes. Preserve the 200 ms progress interval.

## Acceptance Criteria

- After focus leaves and returns to the patterns heading, late success still selects the exact leader, provides one selected tab stop and reads the usual evidence once. Keep the heading focused and avoid a window reveal of the row.
- A retry after a failure can move focus to the target if the user stays. Leaving and returning during that retry supersedes its focus transfer. A late failure retains the FS-247 behavior.
- Keep deliberate same-page and repeated navigation, unrelated focus, stale scope handling and page validation. No additional or intermediate page query.

## Test Cases

Whole-file and minute results, delayed success with and without retry, departure, re-entry, uninterrupted recovery, repeated jump, supersession and exact command identity.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs249-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs249-recovery-1
git diff --check
```

Compare FS-248 and candidate Windows builds with a small Spring fixture. Target the last row of page two in both scopes. Check keyboard and pointer actions, Tab and click re-entry, focus, row geometry, evidence and exact commands, recovery, input hashes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Four of six new tests reproduced the issue on FS-248. All 24 focused cases passed after the change. All commands passed with 555 frontend tests, 118 portable checks, 203 Windows observations identical to FS-248 and eight recovery checks. Seven navigation input hashes matched and 14 exclusive locks passed.

Five Windows pairs compared the FS-248 reference (dbed81e3) and FS-249 (61f0be5c) at 660, 691 and 960 pixels wide by 520 high, with keyboard, pointer and replacement progress variants. The 28,173-byte Spring fixture contains 49 patterns in one minute. Pattern 40 occurs three times. In each scope, hold page two, Tab away and click back on the pattern heading before the first or retried success. All 20 re-entries lost focus on FS-248. FS-249 kept the heading focused at the same screen position on all 20 and aligned pattern 40 within the list. If the list extends beyond the window the row can still be below the fold. A deliberate repeat focused it without further reads. All ten retries without a second departure focused the visible winner.

Each completed jump fetched the requested page once per attempt and one first sample and activity result, plus a neighbor result in the minute view. Recorded investigation commands matched across builds. All ten comparison hashes and exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests and this task.

## Risks

Cancelling the actual selection, losing ordinary recovery focus, pulling the window to the selected row, or misidentifying a leader after a scope change.

## Open Questions

None.

## Review Focus

Selection and focus independence, late successful reads, explicit retry, local list alignment and unchanged evidence requests.

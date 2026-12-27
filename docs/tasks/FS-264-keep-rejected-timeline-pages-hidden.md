# FS-264: Keep rejected timeline pages hidden

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent a timeline response that failed to confirm the selected minute from silently becoming usable when the user changes scope.

## Context

FS-231 checks the latest selection even when the page is shared or already displayed. It hides a mismatch only while that minute remains selected. Removing the filter or choosing another minute can expose the same rejected rows. An inconsistent target and page do not identify which reply was wrong. A fresh read after clearing the filter must be allowed to recover even if the old target is still absent.

## In Scope

Retire the response for the current attempt on a missing selection. Keep recovery local, preserve independent navigation, and validate any fresh attempt against the latest selection.

## Out of Scope

Inferring absent rows, enforcing full pages, changing peak or lookup validation, new IPC, changes to Rust, dependencies, large logs or releases.

## Dependencies

FS-062 minute locator, FS-231 timeline recovery, FS-252 peak consistency, FS-262 pattern recovery and verified FS-263.

## Technical Constraints

Keep the read identity tied to session, page and attempt. Reuse the bounded check of at most 16 minutes when the page or selection changes. No timer, automatic retry, previous page cache, new request or extra scan. Preserve 200 ms progress.

## Acceptance Criteria

- If the selected minute is missing, hide the rejected rows and keep the local retry available through clearing the filter, returning to all patterns or selecting another peak on the same page. Do not re-read the timeline for those scope changes.
- An explicit retry requests only that timeline page. Validate against the current selection, keep a repeated failure local, and recover the intended row or unfiltered entry with normal keyboard focus. Preserve any retained pattern, sample and original source.
- A different page or session can load normally. Obsolete responses cannot hide newer results. A change of selection while a shared read is pending uses the latest target only. Keep ordinary same-page selection and valid empty or sparse results working.

## Test Cases

Missing target on a loaded or newly delivered page, filter removal, whole-file return, same-page peak, repeated failure, manual recovery, unrelated evidence, stale response and valid control.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs264-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs264-recovery-1
git diff --check
```

Compare Windows builds on a small multi-page Spring log. Alter only a fulfilled timeline response to omit an occupied non-peak minute. Confirm retry visibility, focus, rows, scope, evidence and request sequences. Check input and executable hashes, exclusive locks, independent review and exact-commit CI.

## Local Evidence

Both scope-change regressions reproduced on FS-263 and passed after the change. They cover a loaded page, a new page, repeated failure and a fresh response that still omits the obsolete target. All listed commands passed with 641 frontend tests and 125 portable checks. All 207 Windows navigation records matched FS-263 and eight recovery checks passed. Both runs matched executable and fixture hashes and all 16 navigation inputs allowed exclusive locks.

Compared FS-263 (4e710c6b) and FS-264 (2fe9138f) at 660 by 520, 691 by 520 and 960 by 700. Use a 33,906-byte Spring log with 49 occupied minutes, gaps at 00:10 and 00:38 and ERROR peak at 00:41. In a real response move the 00:09 or 00:37 row one minute forward and adjust its successor's previous time. The 16 ordered rows still pass the independent page checks.

In six pairs the old build exposed those rows after clearing scope, returning to all patterns or selecting the peak on the same page. One pair repeated the fault on retry. The candidate kept the error and no rows until a manual retry requested only the current page. Keyboard focus returned to the first row or the selected peak. Both whole-file returns retained the selected group, hex highlight and original source with one source read. A switch to another page and two clean controls worked in both builds.

Four additional runs exercised delayed responses. One late null retry left the new page and focus unchanged. In two cases with an incorrect locator page, clearing scope or choosing a peak before delivery used the shared read without an extra query. When delivered before clearing, that page required one explicit retry and then recovered without the original target. Verified executable and input hashes and exclusive access to all 22 comparison inputs.

## Expected Files

Desktop investigation, App tests and this task.

## Risks

Replaying unconfirmed data, treating an obsolete target as current, losing keyboard ownership on retry, or preventing recovery when the locator supplied the wrong page.

## Open Questions

None.

## Review Focus

Attempt lifetime, same-page reuse, current target at delivery, no new reads and independent pattern and source behavior.

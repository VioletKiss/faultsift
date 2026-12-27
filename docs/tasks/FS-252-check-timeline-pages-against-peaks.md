# FS-252: Check timeline pages against declared peaks

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a timeline page from presenting counts or minutes that contradict the whole-file peaks used to investigate an incident.

## Context

FS-251 checks the summary bounds and FS-231 checks the presence of a selected minute. With an altered timeline reply on FS-251 a keyboard jump to an ERROR peak of four focused a minute showing three. The host already provides the earliest maximum, page and count for each declared series.

## In Scope

Check each returned timeline page against any declared WARN, ERROR and pattern occurrence peaks, including on retry and ordinary paging. Use the existing local page failure and retry.

## Out of Scope

Recomputing maxima, inferring peaks for absent shortcuts, proving unseen pages, changing the summary or host, full scans, new IPC, dependencies, large logs and release work.

## Dependencies

FS-046 and FS-072 earliest maxima, FS-087 scale, FS-231 bounded page validation, FS-235 keyboard focus and verified FS-251.

## Technical Constraints

Use only the current page of at most 16 buckets and up to three summary peaks. Keep counts exact and compare the three series independently. Preserve sparse rows, the current selection check and the 200 ms progress interval. No extra commands, automatic reads or page history.

## Acceptance Criteria

- Every declared peak must fit the page total. Its own page must contain its minute and exact series count. Earlier and later pages must stay strictly on their respective sides in time. A supplied predecessor on a later page must be at or after the peak and may equal it only on the immediately following page.
- Reject any row exceeding a declared maximum or tying it earlier. Accept exact later ties, shared peak minutes, valid negative minutes and large adjacent u64 values. Compare pattern occurrences independently of group counts and severity.
- Hide contradictory rows, offer a safe timeline retry and preserve independent pattern and evidence access. A deliberate retry re-reads just this page and restores the intended selection and existing focus behavior. Respect newer selections, stale reads and replacements.

## Test Cases

Wrong target count, missing peak, impossible page or time order, earlier ties and greater values, later ties, shared minutes, exact large counts, unselected pages, keyboard jump, failed and successful retry.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs252-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs252-recovery-1
git diff --check
```

Compare Windows builds with a 49-minute Spring log. Jump by keyboard to declared peaks. Change a single count in the fulfilled destination page. Check which rows and focus are shown before and after manual retry, actual host calls, hashes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Three new regressions failed on FS-251 and passed with the fix. Four existing tests now supply consistent peak data and retain their assertions. All 19 focused tests passed. All listed commands passed with 604 frontend tests, 118 portable checks, 203 Windows observations identical to FS-251 and eight recovery checks. Seven navigation fixture hashes matched and 14 exclusive locks passed.

Six Windows pairs compared FS-251 (a9c89b08) and FS-252 (81c1435d) at widths 660, 691 and 960 by height 520. Use a 29,109-byte Spring log with 49 occupied minutes, four ERRORs at 00:37 and five WARNs plus three ERRORs at 00:38. On the first keyboard jump change only one returned count. Reduce the target ERROR, WARN or pattern occurrences by one, introduce an earlier ERROR or pattern tie at 00:32, or raise WARN to six at 00:47.

FS-251 focused contradictory pages in all six cases. FS-252 hid their rows and focused Retry each time. Enter requested only page index two once more and restored the correct selected row and focus with no new pattern request. The original pages and modified replies matched across builds. All 12 probe fixture hashes and exclusive locks passed.

## Expected Files

Desktop API, investigation timeline, App interaction tests and this task.

## Risks

Comparing rounded counts, mixing overlapping series, hiding valid ties or disturbing the independent reader during retry.

## Open Questions

None.

## Review Focus

Declared maxima, page ordering, exact comparisons, real sparse results, retry and focus lifetimes.

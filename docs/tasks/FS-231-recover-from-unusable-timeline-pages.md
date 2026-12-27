# FS-231: Recover from unusable timeline pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let the user retry a timeline page that cannot display reliable minute rows or does not contain the minute being investigated. Keep the pattern list and evidence independently usable.

## Context

After FS-230 the pattern panel can recover from unusable responses. A fulfilled null timeline page can still leave the timeline waiting. Invalid counts or times can reach the renderer. On a jump a page without the requested minute can silently leave the selected scope without a row.

## In Scope

Validate the existing bounded timeline payload and confirm a selected minute is present before showing its page. Use the panel's normal retry and focus behavior for unusable results.

## Out of Scope

Rebuilding a timeline, reproving global totals, changing the locator, modifying evidence or pattern behavior, new IPC, automatic retries, dependencies, large-file tests and releases.

## Dependencies

ADR 0008, FS-062 lookup, FS-087 scales, FS-088 gaps, FS-180 located minute focus, FS-227 retry and FS-230 bounded patterns.

## Technical Constraints

At most 16 timeline rows and 100,000 occupied minutes. Validate on receipt and check the current selection against the bounded page when either changes. Keep exact decimal counts, sparse ordered times and prior-page gap context. No re-read on selection within the loaded page, cache of earlier pages, timer or extra file scan. Keep 200 ms open progress.

## Acceptance Criteria

- A missing page, invalid total or row bounds, bad timestamp, ambiguous ordering or malformed series count must end the wait and offer a safe local retry. Hide unusable timeline rows. Retain usable independent panels.
- A lookup or peak selecting a minute absent from the page must expose a retry without silently switching scope. Retry the current page only on demand. Recover the intended row and existing focus policy on success.
- Obsolete responses leave newer work and focus untouched. Keep real empty timelines, short end pages, dates before the epoch, large gaps and exact u64 values working.

## Test Cases

Initial failure, paging, invalid envelopes, negative or oversized counts, duplicate minutes, missing target, selected non-first row, manual retry, newer scope and valid controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs231-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs231-recovery-1
git diff --check
```

Compare Windows builds in isolated WebView2 sessions on small synthetic logs. Change fulfilled timeline responses after host reads. Verify recovery, exact requests, focus, selection and independent evidence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed, including 516 frontend and 107 portable navigation tests. The Windows release executable SHA-256 `996CA6ACA1029D2BCDBDC26336A166AD6D10918D8FC630AFBA87CB108BBBD9B7` matched all 193 prior navigation observations and seven fixture digests. Eight recovery checks passed across four profiles.

The initial null and missing same-page target tests failed on FS-230. A third test switched peaks while a shared page was pending. Recovery used the latest minute and made one explicit page request. Two existing simulated timelines now provide enough occurrences for their group count and include the first row preceding a gap. Prior assertions remain.

Use the 33,906-byte Spring fixture with 49 occupied minutes at 660×520, 691×520 and 960×700 in WebView2. Alter only resolved timeline pages. Exercise initial null, bad time, 17 rows and u64 overflow, then missing row arrays, duplicates, invalid preceding time and nonnumeric counts on Next. Remove 00:09 on the current page or 00:39 on the destination page for an exact lookup or peak. Include a clean lookup and deliver an obsolete null page after navigating to another minute and opening evidence.

Of eleven active faults on FS-230, four lost the investigation view, one stayed busy and neither exact lookup with a missing minute offered recovery. Each put focus on the first unrelated row. All eleven now recover on one explicit retry. Another run chained four faults before successful recovery. All 15 waited for user action with no unusable timeline rows and an available pattern list. Same-page lookup needed no automatic timeline query. Peak recovery retained the same evidence highlight with one source read. The retired reply left the new scope, evidence, calls and focus unchanged. All 27 inputs retained their hashes and allowed exclusive locks.

These checks validate bounded replies and current selection. They do not reconstruct absent optional gap information, prove completeness of other minutes or measure large-file performance.

## Expected Files

Desktop API, investigation timeline, focused frontend tests and this specification.

## Risks

Misidentifying time gaps, repeating requests on local selection, lost keyboard ownership, clearing valid evidence or accepting a different minute.

## Open Questions

None.

## Review Focus

Bounds before traversal, time and number precision, same-page changes, supersession, manual retry and independence of pattern and evidence reads.

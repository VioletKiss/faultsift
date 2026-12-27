# FS-262: Confirm retained pattern destinations

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the selected evidence connected to its pattern when the reader jumps to an active minute, steps to another occurrence or returns to the whole file.

## Context

FS-230 validates the page and frequency action. FS-234 checks the activity and neighbor coordinates. A page can satisfy those checks while omitting the retained group or changing its file-wide count. The reader would still display its source, but the list could offer an unrelated row.

## In Scope

Confirm the retained selection against the newly delivered page before presenting its rows. Use the existing pattern retry and focus behavior, keeping the reader and other regions intact.

## Out of Scope

Validating all unrelated groups or counts, comparing previews, inferring activity membership before a read, changing analysis, commands, permissions, navigation, dependencies, releases and large logs.

## Dependencies

FS-048 to FS-050 activity and steps, FS-178 return focus, FS-230 pattern recovery, FS-234 activity destinations and verified FS-261.

## Technical Constraints

Match by global identifier in the current bounded page of up to 20 groups. Preserve sparse identifiers and compare decimal counts exactly. No extra reads, automatic retries, per-render page scans, new cache or new request parameters. Preserve 200 ms progress.

## Acceptance Criteria

- A newly delivered page for retained evidence must include the selected group and match its global count. On return to the whole file, the displayed count for that group must also equal its global count. Accept different minute counts.
- On a missing row, empty destination or conflicting count, hide the unconfirmed rows and offer the existing local pattern retry. Keep the selected minute, reader mode, highlighted bytes and unrelated controls usable. Never fall back to another pattern.
- Retry only on demand with the same session, bucket and page. On recovery show the selected row without reloading evidence. Respect focus departure and ignore superseded failures. Ordinary changes that clear selection and genuine empty scopes remain valid.

## Test Cases

Activity and sample destinations, steps and whole-file return, sparse scoped groups, missing and conflicting rows, counts above safe integer precision, repeated failure, explicit retry, changed focus, late response and normal navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs262-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs262-recovery-2
git diff --check
```

Compare Windows executions on a small generated multi-page log. Alter only fulfilled pattern replies for the selected group, check visible rows, retry, scope, evidence, focus and call counts, and include an unchanged control. Compare the 207 navigation observations to FS-261, verify recovery, executable and input hashes and exclusive locks, independent review and exact-commit CI.

## Local Evidence

The first four new cases failed on the preceding build. After correction all 16 focused tests passed, including repeated failures and a one-unit count difference above the safe integer boundary. The shared sample fixture now supplies its file-wide count on unfiltered reads. Existing assertions remain. All listed commands passed with 639 frontend tests, 125 portable tests, 207 Windows navigation checks identical to FS-261 and eight recovery checks. All eight pairs of navigation input hashes and sizes and 16 exclusive locks matched.

Compared the FS-261 executable (025fd00b) and FS-262 (6b41ae24) on Windows at 660 by 520, 691 by 520 and 960 by 700. Use a 6,669-byte Spring fixture with 48 occupied minutes, group 0 appearing once at 00:00, twice at 00:03 and once at 00:47. Select it at 00:03, switch to hex and scroll the source to 67. Modify only successful pattern replies after an activity, sample, neighbor or whole-file jump. Omit the group, return an empty scope, change its global count or change its displayed whole-file count.

In eight affected pairs the old build showed no retry. FS-262 rejected all 12 incorrect replies, including two sequences of three. Each manual retry read only the same pattern page. All eight recoveries selected and focused the original group without reloading the source or changing its highlight or scroll position. Two unmodified controls matched, as did a late empty response released after selecting 00:33. All 22 comparison inputs passed hash and exclusive lock checks.

Initial review found that clearing the selection by paging the timeline could uncover a rejected whole-file page. A fifth test failed on that build. The API now checks the retained group during its existing pass over each response. In a separate Windows pair at 660 by 520, the first build (fec18c4a) showed 20 rows with a bad count of 3 after the timeline turn. The corrected build kept the failure visible until one explicit retry returned the correct 4 with no row selected. The turn made only one timeline request in both builds. Both input hashes and locks passed.

## Expected Files

Desktop investigation and API, App tests and this specification.

## Risks

Comparing local counts to global totals, mistaking a sparse group index for a position, invalidating ordinary unselected pages, issuing duplicate queries or losing the active source.

## Open Questions

None.

## Review Focus

Retained selection lifetime, precise comparisons, bounded validation, stale requests, independent reader state and retry behavior.

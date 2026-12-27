# FS-230: Recover from unusable pattern pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the investigation usable when a pattern page resolves without usable rows or fails to confirm the highest-frequency pattern. Offer a deliberate retry before opening evidence.

## Context

FS-221 handles unusable source pages. Pattern reads still trust every fulfilled result. A null result can leave a wait in place. A bad count can reach BigInt in render. On a frequency jump the target can be absent, ambiguous or inconsistent with the action, leaving no selection or opening unconfirmed evidence. ADR 0008 requires bounded pages with exact counts and global group identifiers.

## In Scope

Check the pattern page envelope, essential row fields and frequency destination at the existing command boundary. Preserve the original frequency target across a direct page request and its retries. Route unusable results to the existing local retry UI.

## Out of Scope

Exhaustive validation of preview annotations, other commands and the opened summary, recomputing leaders or ranking results, changing host contracts or resource limits, additional IPC, automatic retries, dependencies, large logs and releases.

## Dependencies

FS-061 scoped frequency, FS-176 whole-file frequency, FS-124 retry destinations, FS-178 entry focus, FS-221 evidence recovery and ADR 0008.

## Technical Constraints

Check up to the existing 20 rows once on receipt. Reject absent pages, invalid totals, rows beyond the page or remaining range, empty rows for nonzero totals, missing or ambiguous group identities, malformed decimal counts or unusable core preview text. Keep counts as exact positive u64 strings. Respect sparse global identifiers in minute pages. Use the host's chosen page and identity. No second query, row cache or per-render validation.

## Acceptance Criteria

- End waits on unusable results with one safe retryable message in the pattern panel. Do not render unconfirmed rows or issue dependent evidence reads. Other controls stay usable.
- A returned frequency page must confirm the advertised target and exact count. For a minute jump preserve the original identity even if the new response advertises another leader. A missing or duplicate target, changed count or contradictory destination must be retryable.
- Retry only on request with the same session, bucket and page. On recovery restore the intended focus and selection without duplicate reads. Ignore superseded results and respect focus moves.
- Accept genuine empty scopes, short final pages, tied leaders, sparse scoped indices and counts above JavaScript integer precision. Keep normal rejection handling and 200 ms opening progress.

## Test Cases

Fulfilled null, invalid rows, invalid or overflowing counts, missing and contradictory leaders, repeated manual retry, scoped and whole-file frequency, a delayed obsolete result and a valid control.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs230-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs230-recovery-2
git diff --check
```

Compare the preceding and candidate Windows builds with isolated WebView2 replies altered only after real pattern reads. Check focus, retry, exact scope, page, evidence identity and request counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The first two new tests failed against FS-229. A third caught the page boundary issue found in review. All listed commands passed on the candidate, including 513 frontend and 107 portable navigation tests. The Windows release executable SHA-256 `3E22D4EC85EF72A68AC2697CE6F4D6B24F13705D486FB5A1147DE0FCEEC2B645` matched all 193 prior navigation observations and seven fixture digests. Four recovery profiles passed eight checks.

Use a 33,906-byte Spring log with 49 occupied minutes, 50 global groups and 49 groups in minute 00:39. In isolated WebView2 instances at 660×520, 691×520 and 960×700, alter only fulfilled pattern replies. Test the initial page with null, missing rows and 21 rows. On Next, supply a nonnumeric count or one greater than u64::MAX. Include an identifier from the next page on page 1 and from the preceding page on page 2. On the second page of a global frequency jump remove, duplicate or change the count of group 39. For minute 00:39 replace or remove the frequency cue. Keep a valid control and release an obsolete null response after selecting another minute.

On FS-229 the twelve active faults produced no retry. One left the panel waiting, two lost the investigation view and four triggered source reads on inconsistent frequency replies. On the candidate all twelve recovered on one explicit retry of the same page. A further scoped run chained five bad replies before recovery. None of these 17 failed attempts displayed rows or issued evidence queries. Each recovered frequency jump selected and focused group 39 and requested its original evidence once. The valid control needed one page query. The obsolete result left the newer selection, focus and evidence unchanged. All 29 probe inputs retained their hashes and allowed exclusive locks.

Initial review blocked acceptance of whole-file identifiers from outside the requested page or beyond the total. Check each whole-file identifier against the requested interval. Keep scoped identifiers sparse. Correct five simulated page providers that reused a first-page identifier or returned scoped data in an unfiltered list. All existing assertions remain in place.

Checks cover bounded rows and the requested leader. They do not prove a page contains every other expected row or authenticate individual annotations. No large-file timing was measured.

## Expected Files

Desktop API, investigation pattern panel, focused frontend tests and this task specification.

## Risks

Treating a valid empty scope as an error, rounding counts, assuming dense minute identifiers, opening a different pattern, stealing focus or silently losing the intended retry.

## Open Questions

None.

## Review Focus

Small bounded checks, target lifetime, manual recovery, precision, request sequence and compatibility with existing navigation.

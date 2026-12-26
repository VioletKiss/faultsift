# FS-221: Recover from missing or unusable source pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Offer recovery when the first sample or a relative page resolves without usable bytes. Keep other investigation actions available.

## Context

FS-220 checks the source_at_byte response before it reaches the reader. The initial sample, Next, Previous, Home, sample switches and segment jumps use source_page. A fulfilled null result bypasses rejection handling and leaves loading active. Missing or invalid bytes can break rendering. Test these transport faults independently of host reads.

## In Scope

Reuse the checked page payload at the command boundary for both modes of requesting original evidence. Handle an absent or unusable page like a retryable source failure. Cover initial load, relative navigation, explicit retry, supersession and exact document bounds.

## Out of Scope

Changing host paging or session checks, recomputing page boundaries from a nominal size, checking every annotation, validating other panels, introducing a cache or retry loop, open progress changes, dependencies, large logs or release work.

## Dependencies

Verified FS-220, FS-219 loading state, FS-056 paging, FS-075 retry focus, FS-100 previous-page alignment, FS-117 focus ownership and ADR-0008.

## Technical Constraints

Reuse the payload checks. Check byte and sample ranges against the captured file length, reject an empty byte array, and check the bounded array only on arrival. Keep the absolute containment test exclusive to byte requests. No extra bridge call, copy or scan of the file. No revalidation on scroll. Keep command failures, current-session retirement, cancellation and 200 ms progress unchanged.

## Acceptance Criteria

- A null or missing result, empty or oversized array, invalid byte or invalid range ends the wait, hides obsolete bytes and offers manual retry. Display a safe message without transport details. Keep selection, mode and scope.
- Retry only the same query on explicit action. Preserve navigation button and retry focus rules, viewport alignment after Previous, and supersession. Do not replace a newer sample or trigger a loop.
- Accept a valid partial page ending at EOF, adjusted UTF-8 splits, negative relative pages and exact offsets beyond Number precision. Preserve existing absolute byte behavior.

## Test Cases

Initial failure, repeated malformed results, retry success, switching samples, valid EOF and malformed bounds, delayed paging, ordinary and absolute navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs221-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs221-recovery-1
git diff --check
```

On Windows, change successful source_page replies in an isolated WebView. Compare initial load and paging failures, keyboard retry, retained sample and mode, exact requests, page bytes, focus, scroll endpoints, fixture digests and release. Include a valid control. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Both new tests reproduced pending null replies on FS-220. All listed commands passed on the candidate, including 495 frontend tests, 103 portable checks, the locked release build, all 187 Windows navigation observations unchanged and eight recovery checks. One existing Spring Classic mock placed three bytes at the old EOF. Its declared file length now ends after those bytes. All assertions are retained.

Using a 24,897-byte Spring fixture and isolated windows 660, 691 or 960 px wide by 520 px high, inject faults only after the host returns a real 8,192-byte page. The baseline stayed busy on a null initial or Next reply, went blank on a missing byte array and showed a pane on an empty array or out-of-file page after Previous. All five candidate runs stopped loading, hid old evidence and kept the selected pattern or paging button focused. One keyboard retry requested just the same sample and page and focused the recovered evidence. The first page in text and Next in hex started at the top. Previous in hex ended at the bottom (scrollTop 6730 and 4457). Exact text or hex, full sample highlighting and the ordinary two-request control agreed.

In three runs a strict visibility check reported a fractional overhang. Three additional measurements placed the 330 px recovered pane at y=190.17 or 190.42, with a center hit and less than half a pixel beyond the viewport. No change to scrolling policy. All fourteen inputs retained their digest and allowed exclusive locking after exit.

## Expected Files

Desktop API, investigation reader, focused tests and this contract. Keep test file sizes consistent with their simulated evidence ranges.

## Risks

Duplicated checks, extra byte access on scroll, rejecting valid signed pages, lost retry context or reviving obsolete evidence.

## Open Questions

None.

## Review Focus

Bounded shared validation, evidence visibility, reload counts, retry focus, compatibility with real pages and existing byte jumps.

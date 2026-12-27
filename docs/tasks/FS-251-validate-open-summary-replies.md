# FS-251: Check desktop summaries before displaying a publication

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a malformed summary from blanking the window, misleading the reader or exposing invalid navigation targets after opening a file.

## Context

FS-201 and FS-202 check session IDs. With a real new ID on FS-250, a malformed event count, grouping object or out-of-range peak date crashed rendering in Windows. An out-of-range group total was displayed as genuine.

## In Scope

Apply one summary check to direct opens and automatic or manual confirmation. Cover the values consumed by the investigation and the distinction between readable and retired sessions.

## Out of Scope

Recomputing statistics, cross-checking totals across fields or later pages, matching the requested profile to the result, host changes, new commands, scans, dependencies and release work.

## Dependencies

FS-166 publication recovery, FS-169 manual confirmation, FS-170 stale release and the checked IDs of FS-201 and FS-202. Continue from verified FS-250.

## Technical Constraints

Validate only the fixed summary. Reuse exact decimal u64, minute and paging bounds. Keep the 200 ms progress interval and existing request ownership. No additional host work on success or automatic retry loop.

## Acceptance Criteria

- Require a newer ID, a string filename, a supported profile, boolean flags, canonical decimal u64 size and totals including all grouping and untimed series fields, and an integer group total from zero through 16,384. Reject the retired session discriminator even when falsy.
- Require explicit null or usable peaks with aligned representable minutes, integer pages within 100,000 buckets and positive u64 counts. Require null or a whole-file leader with at least two groups, a valid index and corresponding page, a count of at least two within u64 and a boolean tie flag.
- For a malformed direct success, confirm once with the original request and predecessor. Only a validated publication can trigger list reads. A malformed resolved confirmation hides unverified evidence and offers a new open without retry or close. Preserve manual confirmation on transport loss, stale release, null, empty logs and exact large numbers.

## Test Cases

Corrupt direct and recovered fields with otherwise valid IDs. Include replacement, manual recovery, missing fields, wrong types, numeric boundaries, pre-epoch minutes, trusted large counts, and a clean subsequent open.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs251-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs251-recovery-1
git diff --check
```

Compare Windows apps on a 49-minute Spring fixture. Change one field of the real fulfilled summary at the WebView boundary, including on recovery after a simulated lost reply. Check rendering, requests, focus, fixture hashes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The focused open and confirmation tests went from 39 failures on FS-250 to 62 passes. All listed commands passed with 601 frontend tests, 118 portable checks, 203 Windows observations identical to FS-250 and eight recovery checks. Seven navigation hashes matched and 14 exclusive locks passed.

Seven Windows pairs compared FS-250 (6ae80764) and FS-251 (a9c89b08) with the 27,939-byte Spring log at widths 660, 691 and 960 by height 520. Keep the real host publication. In direct replies substitute a nondecimal event count, a null grouping, a peak at second 86400000000060, 16,385 groups or a whole-file leader at index 48 on page zero. In two more cases drop the direct reply and inject the bad event count or null grouping into the confirmation.

FS-250 left a blank window five times, displayed 16,385 groups once and failed to load patterns once. FS-251 recovered all five direct replies with one confirmation each and no second open. Both lists loaded for the confirmed ID, showing 49 events and 49 groups. Both corrupted confirmations focused the alert dismissal without any list or close request. No rendering errors remained. All 14 fixture hashes and exclusive locks passed.

## Expected Files

Desktop API, App, App interaction tests and this task.

## Risks

Accepting a plausible ID with unsafe data, rejecting valid large or empty results, losing a real publication or confusing session retirement with readable evidence.

## Open Questions

None.

## Review Focus

Both publication paths, exact integer and coordinate bounds, direct versus recovered failures and no extra reads on success.

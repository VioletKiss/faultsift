# FS-239: Confirm sample minutes before displaying original evidence

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent an invalid sample minute, clock or count in a fulfilled source reply from breaking the investigation or offering a misleading jump.

## Context

The host obtains the minute, occurrence count and display clock from the same parsed timestamp. The source reader consumes these fields on every page. A bad count can throw in BigInt, an invalid minute can throw in the date formatter and an impossible page can lead away from the sample. Validate the three fields together before publication. Rendering a partial cue would hide a contradictory destination. Looking it up separately would add a query to every page.

## In Scope

Both source commands, the current time axis and group index, existing sample-minute and retry behavior, focused tests and matching mock metadata.

## Out of Scope

Reparsing log timestamps or raw pages, changing the host or wire format, replacing the host label, inferring counts from other replies, ordering by sample time, additional lookups, dependencies, large logs or releases.

## Dependencies

FS-052 sample jumps, FS-064 host-formatted sample clock, FS-133 sample counts, FS-234 bounded activity targets and the verified FS-238 reader.

## Technical Constraints

Use only the existing request, document time axis and returned metadata. Reuse the existing minute checks and exact decimal helpers. Use the displayed minute and explicit signed offset to check agreement without parsing a date string or consulting the system time zone. Keep the original label and precision. Fixed work once per reply, no retained page, new listener, command or scan. Keep the 200 ms progress interval and current stale-session behavior.

## Acceptance Criteria

- Accept three null fields for an untimed occurrence. For a timed sample require a renderable whole minute, a feasible timeline and pattern page for its group, a positive decimal u64 count and a matching millisecond clock on the document axis. A UTC label includes the original signed offset. Support pre-epoch minutes, offset date rollover, sparse positions, large counts and file order independent of time.
- Reject incomplete, malformed and contradictory metadata through the current safe manual retry. Hide the source and sample action until confirmed. No automatic retry or navigation to an unconfirmed minute.
- Preserve the selection, scope, mode and existing focus rules. Retry exactly the failed query and recover the original bytes, mark and destination. Ignore a late response after changing samples.

## Test Cases

Relative and absolute reads, first and last samples, missing or non-string fields, impossible pages, unsafe dates, inconsistent clocks and axes, invalid counts, u64 maximum, untimed samples, supersession, navigation and explicit recovery.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs239-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs239-recovery-1
git diff --check
```

Compare both Windows executables with the FS-238 Spring fixture at widths 660, 691 and 960 px. Modify one fulfilled host response per case and check the failed presentation, manual retry, command sequence and recovered source metadata. Verify both local civil and UTC clocks, hashes, exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 532 frontend tests, 113 portable driver tests, 199 Windows navigation and eight recovery checks. The navigation records and seven input hashes matched FS-238. Three focused reply tests failed on the baseline. Five existing mocks with valid targets and counts needed their corresponding host clock.

On the 47,337-byte Spring fixture, ten Windows comparisons altered the count, minute, page or clock on one fulfilled response. FS-238 left an empty window for a nonnumeric count, an out-of-range minute and an object clock. It also accepted missing or contradictory timestamps, infeasible navigation pages and a zero count. All ten now show manual retry with the source and its time action hidden. Each retry requested the same page or byte exactly once and recovered exact bytes, mark, target, clock, count, mode and focus.

Both builds also read two valid files in reverse chronological order. The 230-byte Spring file crossed the UTC year boundaries at 9999 and 0000 with offsets −23:59 and +23:59. A 124-byte Logback file covered leap day 2000 and a pre-epoch local clock. Both samples and the final minute jump matched without extra source reads. Verified the executable hashes, all 24 input hashes and exclusive locks after exit.

A separate API probe paired five civil minutes (0000-01-01, 1969-12-31, 1970-01-01, leap day 2000 and 9999-12-31) with all 2,879 signed minute offsets and local time. Used the maximum u64 count and last feasible pages. All 14,400 valid replies passed and all 28,800 with a wrong minute or second 60 offered retry.

## Expected Files

Desktop API checks, reader call site, frontend tests and this task.

## Risks

Applying local machine offsets, treating midnight rollover as a mismatch, losing precision, confusing page time with sample time or retrying another query.

## Open Questions

None.

## Review Focus

Clock agreement with the host, minute and sparse page bounds, no conversions of displayed values, recovery and obsolete-read protection.

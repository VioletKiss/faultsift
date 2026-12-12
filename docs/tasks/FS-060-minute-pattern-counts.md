# FS-060: Distinguish pattern occurrences from distinct groups per minute

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Tell repeated occurrences of a single failure apart from multiple distinct patterns before choosing a minute for investigation.

## Context

A two-event, one-pattern example in FS-059 showed how easily the timeline's pattern series can be mistaken for a count of distinct groups. ADR-0007 defines this series as occurrences. Each occupied group has exactly one entry in the sorted activity slice for the minute. Use its length instead of introducing a counter in the scan, deriving a count from WARN and ERROR, or loading a pattern preview for every bucket.

## In Scope

One additional bounded group count per timeline row, distinct visible and accessible labels, compact table layout, precise counts and targeted checks. Keep the existing sample workflow reachable from the minute.

## Out of Scope

Changing eligibility, occurrence counts, series scaling, profile parsing, time axes, snapshot state, sorting, pattern identities, peak selection, user preferences or release contents.

## Dependencies

Continue the verified FS-059 desktop investigation branch. Reuse the ready M5 timeline, FS-046 peak navigation, FS-047 paging and FS-055 desktop checks.

## Technical Constraints

For each of at most 16 requested rows, use the length of the borrowed group activity slice for its exact minute. Use the existing indexed range lookup. No scan of all activity, new index, per-group allocation, file reads or extra IPC. Distinct groups are capped by the desktop pattern budget. Keep unbounded occurrence counts as decimal strings through IPC and retain the three existing series.

## Acceptance Criteria

- Separately label and display pattern occurrences and distinct groups in each minute, including zero groups. Do not imply that severity and pattern counts are additive. Give each minute button a meaningful accessible name including the time and all four counts.
- Distinct group count matches the total of the scoped pattern list, including when that list spans pages. Repeated events, sparse and negative minutes and adjacent minutes are independent.
- Retain minute selection, scope clearing, first and last evidence, active-minute stepping, paging and WARN/ERROR peak jumps. Keep the existing occurrence bars and exact labels. No additional requests on selection or render.
- Support a 660 × 520 window and narrow two-column layout. Do not clip counts or make the page scroll horizontally.

## Test Cases

One repeated pattern, multiple groups in one minute, activity in nonadjacent minutes, no eligible pattern, more than 20 groups, second timeline page, large decimal occurrence counts and a scoped sample.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/navigation.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Use small synthetic logs on Windows for the standard navigation check and compact paging regression. Confirm two occurrences of one pattern and a minute with more than 20 patterns, comparing to the filtered result. Require independent review and Windows, Ubuntu and frontend CI for the commit.

The Windows build passed 15 navigation checks and 11 paging checks at each of 660 × 520 and 691 × 650. The paging fixture had 108 events across 48 minutes. Minute 31 had 48 matches across 48 groups. Minute 32 had two matches in one group. Both ERROR peak minutes had seven matches in one group. The scoped pager showed the expected totals. A separate copy of a rendered row tested layout with the maximum u64 display string and 16,384 groups without generating a large input.

## Expected Files

Desktop timeline adapter and tests, typed response, React investigation panel, styles, frontend tests, small navigation probe and task.

## Risks

A minute can contain a WARN or ERROR with no eligible group. Pattern events need not equal the sum of severity counts. The number of visible patterns can be less than the scoped total. Compact columns must leave timestamps legible.

## Open Questions

None.

## Review Focus

Accurate group counts using the same minute as the pattern filter, unchanged series semantics, bounded reads and responsive keyboard navigation.

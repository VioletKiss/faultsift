# FS-088: Make sparse timeline spacing visible across pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish consecutive minutes from widely separated time buckets while investigating an interval, even when opening a page directly.

## Context

The timeline omits minutes with no WARN, ERROR or pattern contributions. Two neighboring rows can be years apart. A page-local comparison misses the first row after a page turn or peak jump. Fetching another page would cost another request. The ready sorted slice already has the predecessor of every row.

## In Scope

Include the previous occupied minute start with each existing desktop timeline row, indicate nonconsecutive starts in that row, and describe the previous timestamp, axis and exact distance to assistive technology. Cover cross-page, scope and keyboard behavior.

## Out of Scope

Inferring downtime, event-to-event duration or missing records, detecting anomalies, estimating activity, generating empty rows, storing history, changing selection or the time axis.

## Dependencies

Continue verified FS-087. Keep FS-081 pattern spacing distinct from timeline spacing. Preserve FS-076 paging, FS-077 scope navigation and the ADR-0008 page contract.

## Technical Constraints

Use the existing sorted occupied buckets, a bounded predecessor lookup, and the same 16-row limit. No extra IPC calls, scans, indices, new dependencies, local time conversion or work proportional to the gap. Keep product logic in the current core and only project existing coordinates and format them for the desktop.

## Acceptance Criteria

- First occupied minute has no predecessor. All later minutes reference the immediately preceding occupied bucket on the same axis, including a page's first row on direct access. File order, INFO-only minutes without patterns and invalid timestamps must not create false neighbors.
- For starts more than a minute apart show the exact distance in days, hours and minutes. Use bucket start spacing. Distinguish this from elapsed time between events or a claim of no logging. Keep consecutive and initial rows compact.
- Keep the original row name and add the previous timestamp, time axis and spacing to its accessible description when indicated. No new tab stops, focus changes, broken column alignment, clipped content or horizontal overflow at compact desktop widths.
- Preserve page and peak jumps, selection, retries, stale response handling, scale toggles, scope navigation and evidence. No old spacing while loading, on failure, or after replacement.

## Test Cases

Dense, empty and sparse timelines, page boundary, huge date separation, UTC and log-local civil time, pre-epoch, duplicate and out-of-order records, ignored or untimed events, direct jump, failed read, late reply, session replacement and keyboard selection.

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
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs088-nav-1
git diff --check
```

Run focused frontend tests with different workstation time zones. On Windows, use a small synthetic file with gaps inside and across pages in 660 × 520 and 691 × 650 windows. Check rendered text, accessible descriptions, navigation, alignment, scroll and selected evidence. Require independent review and full-commit Windows, Ubuntu and frontend CI.

The Rust workspace passed 239 tests plus eight child-process checks. All 110 frontend tests and 15 driver tests passed. Seven focused cases passed again under America/Los_Angeles and Asia/Shanghai.

The Windows release build passed 37 standard checks and 11 checks at each window size. A 4,795-byte fixture contained 20 occupied minutes in shuffled file order, including a peak on the second page. The WebView accessibility tree retained the original names and exposed nine spacing descriptions on the first page and three on the second, compared to zero on the previous build. The direct peak jump showed 1 day 2 hours 3 minutes, and the final gap was 2,932,894 days 18 hours 48 minutes. After replacement, the local clock step from 01:59 to 03:00 showed 1 hour 1 minute. The selected minute, pattern and first sample in hex survived scope navigation and scale changes.

## Expected Files

Desktop timeline DTO and tests, API types, timeline view, CSS, frontend tests and this contract.

## Risks

Confusing time buckets with event spacing, relying on page history, off-by-one indexing, conflating pattern and timeline neighbors, stale hints and increased row height during keyboard navigation.

## Open Questions

None.

## Review Focus

Correct predecessors from existing data, exact UTC and civil-axis semantics, compact and accessible labels, bounded reads and unchanged interactions.

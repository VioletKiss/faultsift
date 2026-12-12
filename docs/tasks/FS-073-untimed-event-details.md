# FS-073: Account for WARN, ERROR and pattern matches outside the timeline

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Help investigators tell whether a missing or invalid timestamp kept important events out of the minute list and peaks, including when the entire timeline is empty.

## Context

The existing timestamp footer counts logical events with missing or invalid time, including ordinary messages. It cannot say which series are affected. The same occurrence can contribute to a severity and match a pattern. The minute list and peaks omit untimed events, while whole-file groups still contain their matches. Reconstructing counts from visible pages would miss these cases. Use the two exact UntimedCounts summaries from M5.

## In Scope

Fixed-size series counts in the open summary, a file-wide breakdown accompanying the unchanged timeline footer and regression tests.

## Out of Scope

Extra reads, new commands, per-minute diagnostics, additional event retention, inferred times, navigation changes, filtering, new dependencies or changed aggregation rules.

## Dependencies

Continue verified FS-072. Preserve existing footer event totals, FS-071 grouping details and all three timed peaks.

## Technical Constraints

Keep each category's WARN, ERROR and pattern event counts separate as exact decimal strings. Do not add the series or treat pattern occurrences as groups. No added work per event and no new file access, locks or IPC calls.

## Acceptance Criteria

- Keep the existing missing and invalid time totals. When either is positive, offer a keyboard-accessible file-wide table with one row per positive event category. Show all three series, including zeros. Hide this disclosure if both totals are zero.
- Initially expand if any contribution is omitted, including an empty timeline with untimed matches. Otherwise leave it compact. Explain that severity and pattern counts overlap, peaks exclude these contributions and file-wide patterns retain the matches.
- Toggling cannot cause a read or disturb a selection, source or page. File-wide counts and user disclosure choice survive minute changes and unsuccessful replacement. Use fresh defaults on successful replacement. Hide in empty and stale recovery.
- Preserve exact large integers and readable labels on a compact window. Never count untimed occurrences toward timed peaks or suggest that untimed events can be assigned to a minute.

## Test Cases

Missing header, ordinary INFO, invalid times with valid WARN and ERROR, invalid logger, repeated pattern matches, INFO primary exception, overlap, all untimed, all timed, compact widths, keyboard use and session changes.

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
git diff --check
```

On Windows, use small fixtures to check series counts, layout, disclosure and timed peak navigation on the release build. Repeat standard navigation. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The release build passed 17 checks each at 660 × 520 and 691 × 650. In a 58-event fixture the missing-time event had zero contributions. The 16 invalid-time events had four WARNs, seven ERRORs and 12 pattern occurrences. Tests checked the independent timed peaks, keyboard toggling, preserved last-sample hex evidence, failed replacement and subsequent recovery. Separate layout probes rendered six maximum u64 strings without clipping or overlap. The same executable passed 25 standard navigation checks and 13 peak checks.

## Expected Files

Desktop summary adapter and tests, API types, investigation view, styles, frontend tests and this spec.

## Risks

Adding overlapping counts, confusing time quality and failure evidence, double-counting with timed rows, replacing the footer contract or implying a minute-specific breakdown.

## Open Questions

None.

## Review Focus

Correct count mapping, overlap, precision, session continuity, keyboard behavior and bounded rendering.

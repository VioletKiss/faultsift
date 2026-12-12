# FS-062: Locate a known minute on the occupied timeline

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0007, 0008

## Goal

Investigate a known incident minute directly, including when no signal was recorded at the requested minute.

## Context

Page numbers give no indication of the timestamp on a sparse timeline. Repeatedly fetching pages can be expensive. Use the sorted occupied minute starts in the current session. Choosing a different minute silently would put investigators in a different scope. A missing minute should leave the current evidence in place and offer a deliberate choice of the nearest earlier or later occupied minute.

## In Scope

A compact keyboard-accessible time locator, strict minute entry on the displayed axis, one bounded lookup through the existing session query guard and explicit handling for holes and failures. Reuse current selection, paging and evidence navigation.

## Out of Scope

Text search, parsing timestamps from arbitrary log text, timezone conversions, fuzzy matching, filling gaps, new indices, parsing or scan changes, progress changes or plugins.

## Dependencies

Continue FS-061, preserving FS-046/047 timeline navigation, FS-050 activity and FS-061 minute selection. Use the same UTC or local civil axis as the displayed minute labels.

## Technical Constraints

Look up one aligned start second with binary search among already occupied rows. Return only exact or immediate neighbor coordinates and zero-based timeline pages of 16 rows. Do not scan activity, issue intermediate page queries or read log bytes. Preserve the session and snapshot freshness checks. Do not use the machine timezone.

## Acceptance Criteria

- Provide a discoverable minute entry with axis label, YYYY-MM-DD HH:mm hint and keyboard submission. Accept displayed minute precision, pre-epoch times and Gregorian leap dates. Reject invalid dates, normalization, seconds and zone suffixes locally with an accessible error.
- For an exact match select and reveal that minute, preserving evidence and avoiding page reads if already selected. Use the same scope reset as manual minute selection for a new minute. Cross directly to its page.
- When missing, explain the lack of a timeline record and show explicit earlier and later choices only where present. Keep the existing scope and evidence until a choice. Empty timelines must be handled without inventing a minute.
- Keep keyboard focus usable and allow dismissal. Guard repeated activation, edits, dismissal, changed selection, replaced sessions and late results. Handle transient errors and stale file or session responses using existing recovery behavior.
- Keep compact single- and two-column layouts, the existing peaks, direct paging and pattern shortcuts.

## Test Cases

Negative times, year and month boundaries, leap day, invalid calendar dates, UTC and log local time, sparse minutes and extremes, an empty result, a gap straddling two pages, repeated submit, retry, edits and late responses.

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

On Windows use a small synthetic sparse timeline to check exact and gap navigation, keyboard input, scope and evidence in compact windows. Repeat standard desktop navigation. Require independent review and Windows, Ubuntu and frontend CI for the commit.

The 4,227-byte Windows fixture had 34 occupied minutes, with 00:28 and 00:30 on opposite sides of the first page boundary. Both 660 × 520 and 691 × 650 passed 20 checks covering the 00:29 gap, one-sided choices, repeated lookups, last-sample hex evidence, negative times and leap dates. The standard navigation and FS-061 pattern scenarios each passed 15 checks. The minute unit tests also passed with TZ set separately to America/Los_Angeles and Asia/Shanghai.

## Expected Files

Desktop adapter and command registration, typed API, locator and investigation view, styles, tests and this contract.

## Risks

The machine timezone can shift local labels. JavaScript dates can silently roll over invalid dates. A gap is not proof that the log contains no events. An earlier response must not select a minute after the user moves on.

## Open Questions

None.

## Review Focus

Time-axis fidelity and validation, sparse positions, bounded lookup, evidence preservation and stale-result handling.

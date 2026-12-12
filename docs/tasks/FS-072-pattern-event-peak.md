# FS-072: Jump to the highest minute by pattern occurrences

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Locate the minute containing the most grouped events from anywhere in an open investigation, then use the existing filtered patterns and sample reader.

## Context

FS-071 distinguishes matching events from distinct patterns. A minute with many matches of one pattern can exceed a minute with many unique groups. A primary exception at INFO may contribute to the pattern series without contributing to WARN or ERROR. Severity counts can also include events that did not qualify for a pattern. Adding severities or ranking only visible rows would give the wrong answer. Use the existing pattern_events series from the same sparse buckets as FS-046.

## In Scope

A third peak from the existing peak traversal, one optional document field, a labeled keyboard-accessible shortcut and tests.

## Out of Scope

Scoring, ranking patterns, sorting results, new commands or profiles, changes to grouping, sampling, resource limits, scan behavior or polling.

## Dependencies

Continue verified FS-071. Preserve the FS-046 severity results, FS-060 distinct group counts and FS-061 minute-specific shortcut. Keep the existing severity query usable.

## Technical Constraints

Use constant extra space and one pass over the ready sorted timeline to find all three peaks on the worker. No scans of the input file or pattern activity, new per-event work, additional locks or extra requests for peak data. Preserve the same exact count, timestamp and page representation as severity peaks.

## Acceptance Criteria

- Choose the earliest occupied minute with the largest positive pattern occurrence count, with no double counting. Exclude untimed events and ignore group cardinality and severity when comparing. Leave the target absent if no timed matches exist.
- Provide a separate pattern occurrence shortcut with accurate scope, count and time axis. Keep it even when the timestamp matches a severity peak. Keep all-time selection initially and preserve the original severity shortcuts.
- Select and reveal the minute, even on a distant sparse page, and show that minute's pattern list. Avoid intermediate page reads. Repeating the jump must preserve the selected evidence and avoid new reads.
- Keep the existing obsolete-response, retry and replacement behavior. Support keyboard use, exact decimal counts above the safe JS integer limit and compact windows.

## Test Cases

No matches, only untimed matches, out-of-order events, earliest tie, sparse page beyond the first, INFO with primary exception, repeated matches versus many groups, unrelated severity peak, repeated jump, late replies and replacement.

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

Exercise the release build with small Windows fixtures and verify the sparse target, compact layout, filtered evidence and keyboard focus. Repeat standard navigation. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The Windows release passed 13 checks each at 660 × 520 and 691 × 650. A reverse-ordered fixture had 113 events across 48 occupied minutes plus untimed contributions within that total. The earliest tie at 11 pattern occurrences reached the 31st occupied minute, independently of 13 ERRORs, 12 WARNs and the seven-group minute. Keyboard activation retained the last sample, hex mode and scroll position on repeat. Separate files covered a pattern-only peak, coincident peaks and invalid times. The same build passed 25 standard navigation and 16 grouping checks.

## Expected Files

Core timeline and tests, desktop document adapter and tests, API types, investigation view, styles, frontend tests and this spec.

## Risks

Confusing occurrences with distinct groups, counting overlaps twice, ranking a partial page, including untimed matches and losing the current evidence.

## Open Questions

None.

## Review Focus

One-pass peak selection, earliest tie, preserved API semantics, page mapping, state transitions and visibility at minimum width.

# FS-046: Navigate directly to WARN and ERROR peaks

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop follow-up
- Related ADRs: 0007, 0008

## Goal

Reach the minute with the most timed ERROR or WARN events from any page of a ready desktop timeline.

## Context

The investigation starts with a suspicious time interval. The current page displays only 16 occupied minutes. Ranking visible bars cannot find a peak elsewhere. Fetching every page would scale UI state and IPC with the result size.

## In Scope

A core query over sorted buckets and two optional desktop summary fields. Accessible shortcuts in the timeline select the corresponding existing time scope and reveal its row.

## Out of Scope

Anomaly scoring, thresholds, pattern ranking, automatic initial selection, different bucket widths, new permissions, scans or changes to cancellation or 200 ms polling.

## Dependencies

FS-030 sparse timeline, FS-040 paging and session lifecycle, FS-044 read recovery.

## Technical Constraints

Rust computes both maxima together over already materialized buckets with constant extra storage. Do this once on the open worker outside the sessions lock. Preserve session identity and existing validated page queries. Send at most two targets, each with start second, zero-based timeline page and exact decimal count.

## Acceptance Criteria

- For each severity use the earliest bucket with the largest positive count. Exclude missing and invalid times, implicit gaps and pattern-only activity. Hide absent shortcuts and keep the original all-time view on open.
- One activation selects the matching minute, reveals the selected row even below the fold and filters the pattern panel. A new scope clears obsolete source evidence. Repeating the same jump preserves current evidence. Ordinary paging and clearing the filter remain available.
- Keep exact counts and existing UTC or civil labels. Support keyboard use, 660 px width, transient page retry, out-of-order responses and session replacement. No sequential page walk.

## Test Cases

Empty and untimed input, ties, negative seconds, out-of-order events, sparse late pages, missing severity, exact counts above 2^53, scope changes, delayed replies and stale sessions.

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
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Use a small synthetic multi-page file in the Windows desktop through the native picker. Verify both shortcuts, selected row visibility, scoped pattern counts, clearing and narrow layout. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

For the desktop check, create 48 minutes of Spring Boot Modern records, in descending minute order from 00:47 UTC to 00:00 UTC on 1970-01-01. Use seven identical ERRORs per minute at 46 and 47, five identical WARNs at 31 and a single WARN in each remaining minute. Give each severity one distinct logger and one constant message. Use CRLF and omit the final newline.

At 660 × 520, verify the unfiltered first page, press Enter on ERROR and check the visible selection at 00:46 on page 3 and the count 7 / 14. Select its source and repeat the jump. Press Space on WARN and verify the visible selection at 00:31 on page 2, count 5 / 50 and cleared source. Clear the scope and check both global patterns.

## Expected Files

Core timeline and tests, desktop summary, IPC types, timeline panel, styles and tests, this contract.

## Risks

A peak at the bottom of a page can be hidden inside the scroll area. Late reads must not restore another selection or move focus after later interaction.

## Open Questions

None.

## Review Focus

Global versus page-local peaks, exact ties, session and selection isolation, bounded payload, keyboard and scroll behavior.

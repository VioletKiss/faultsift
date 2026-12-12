# FS-071: Explain how the open file contributed to failure patterns

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0006, 0007, 0008

## Goal

Explain why a recognized log can have few or no failure patterns, and account for events excluded from grouping without rescanning the file.

## Context

FS-070 covers missing headers. An INFO log with valid timestamps can also have an empty timeline and pattern list. Some WARN events can appear on the timeline without forming a group. Inferring the reasons from visible rows, the number of groups or timeline counts would lose information. The completed M4 aggregate already classifies each event once and records each exclusion. Present these exact file-wide counts with a native disclosure in the pattern panel.

## In Scope

Document summary fields, a keyboard-accessible file-wide breakdown beneath the pattern list, precise empty timeline wording and tests.

## Out of Scope

New commands, filters, minute-specific exclusion counts, new parsing or grouping rules, per-event diagnostics, extra I/O and dependencies.

## Dependencies

Continue verified FS-070. Keep format provenance, missing-header guidance and the existing M4 and M5 semantics.

## Technical Constraints

Serialize the six existing counters as decimal strings. The total already exists on the document. Use lossless formatting at the UI boundary. No per-event changes, list scans or extra queries. No retention of excluded data. The reasons are mutually exclusive in the existing core order.

## Acceptance Criteria

- Distinguish grouped logical events from distinct patterns. Show the exact eligible and total event counts, including repeated and untimed occurrences.
- List nonzero exclusions for fallback, missing logger, empty logger, invalid logger and lack of recognized failure evidence. Explain the valid logger and severity or primary exception requirement and that each excluded event counts once.
- Clearly label the file-wide scope even during a minute filter. Never imply that blank timeline results mean all timestamps are invalid. Identify the WARN, ERROR and pattern series and valid time requirement.
- Start expanded if the file has zero groups. Otherwise keep the explanation compact. Allow keyboard toggling without a read or a change to the selected pattern, source, page or minute. Keep the user's choice across filter changes and unsuccessful replacements. Reset on successful replacement and hide in empty or stale recovery.
- Keep u64 counts legible at minimum size without clipping. No new desktop permissions or dependencies.

## Test Cases

Repeated and untimed matches, an INFO primary exception, no evidence, logger errors, fallback, all eligible, empty and replaced files, selection retention, exact values beyond safe JS integers, keyboard and compact layouts.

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

Exercise small Windows fixtures for empty and mixed pattern results, keyboard use and switching scopes. Repeat standard desktop navigation. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The release build passed 16 checks each at 660 × 520 and 691 × 650. Four of 14 events matched three patterns. The ten exclusions comprised one fallback, two empty loggers, three invalid loggers and four events without failure evidence. Tests covered a minute with three WARNs and no pattern, 1,003 ordinary INFO events, all eligible events across two pages and retained selection across keyboard toggles and replacement failure. Separate layout probes used the maximum u64 string in the disclosure and counts without clipping or overlap. The same build passed 25 navigation and 17 format checks.

## Expected Files

Desktop document adapter and tests, API types, investigation view, styles, frontend tests and this spec.

## Risks

Equating patterns with occurrences, double-counting failures, obscuring the global scope while filtered, accidental requests, silent rounding or focus loss.

## Open Questions

None.

## Review Focus

Correctly mapped categories, old-session handling, boundedness, precision and disclosure behavior.

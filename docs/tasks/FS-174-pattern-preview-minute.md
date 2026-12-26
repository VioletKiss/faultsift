# FS-174: Identify the global preview minute in filtered patterns

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep an investigator from attributing an order ID or other variable text in a pattern preview to the wrong minute before opening evidence.

## Context

A filtered count describes the selected minute. The logger and message still come from the global first occurrence in file order. Different IDs can normalize to the same pattern and file order can differ from time order. FS-052 identifies the opened sample but does not explain the preview on the way there.

## In Scope

Label the preview column as the global first sample. For a minute filter, flag rows whose representative falls in a different minute or has no reliable timestamp. Give the actual minute and time axis when available. Keep matching rows compact.

## Out of Scope

Per-minute samples, new commands, parser, timeline or identity changes, extra reads, navigation changes, progress tuning and large scans.

## Dependencies

Verified FS-173 desktop and FS-052 sample bucketing.

## Technical Constraints

Return one nullable numeric firstMinute per existing row, at most 20 per page. Map the retained first timestamp with the timeline's bucket_start. Do not infer time from activity or parse previews. Keep counts and offsets exact and retain existing stale reply handling.

## Acceptance Criteria

- Filtered rows identify the global first sample even after opening the last one. A different minute shows a readable, accessible notice with the date, minute and UTC or log-local axis. An untimed first sample is explicitly identified without assuming epoch zero.
- Matching and unfiltered rows add no extra notice. Counts, text, keyboard selection, sample navigation and evidence remain intact.
- Changing scope discards obsolete pages and notices. The cue wraps in a narrow window and does not create a new focus stop or query.

## Test Cases

Exercise normalized varying IDs, reverse file order, negative and zero minutes, offset conversion and invalid first timestamp. Check scope switches, last sample and obsolete results.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs174-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs174-recovery-1
git diff --check
```

Compare an isolated Windows release with FS-173 on small synthetic files at 660 × 520 and a wider size. Check visible text, counts and keyboard navigation. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 271 Rust tests, 366 frontend tests, 84 portable navigation tests, 157 Windows navigation checks matching the FS-173 baseline and recovery on four profiles. No dependency changes.

In isolated Windows WebView2 runs, a 291-byte Logback fixture included orders at 00:03 and 00:17 with orderId=11 and orderId=12, a second group with an invalid first date and a single in-minute group. A 585-byte Spring Boot Modern variant crossed the UTC epoch with a +01:00 offset. In both FS-173 controls the filtered row showed orderId=11 and 1 / 2 without a minute warning. The new build identified 00:03 log-local or 1969-12-31 23:59 UTC and marked the invalid preview separately. Matching and global rows had no extra cue.

Four runs at 660 × 520, 1280 × 768 and 691 × 520 (both profiles at the split layout boundary) checked wrapped text, accessible button names, Ctrl+Enter, changing to the last sample, matching minute and global reset. Each used three pattern requests after initial display for three scope changes. Input hashes and exclusive reopen checks passed. Generated fixtures and probes stayed under target.

## Expected Files

Desktop document and Rust tests, API types, Investigation view and styles, App tests and this contract.

## Risks

Chronological extrema and a currently selected last sample can both misidentify the preview. Long notices can be hidden by preview ellipses.

## Open Questions

None.

## Review Focus

Identity of the representative, offset semantics, absence vs zero, query bounds, scope changes and accessibility.

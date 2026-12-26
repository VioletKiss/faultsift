# FS-133: Show the selected pattern count in the sample minute

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Show how often the selected pattern occurred in the displayed sample's own minute before the reader decides to jump there.

## Context

Global samples follow file order. In an out-of-order log, both samples can fall inside the activity interval and miss all three activity summary destinations. The source response already resolves the exact scoped row for the sample minute.

## In Scope

Expose the scoped count with each source response. Show it beside the sample minute and describe the destination on the existing jump button. Cover both time axes, global and scoped views, context pages and byte positioning.

## Out of Scope

Core algorithms, reordering samples, changes to activity or neighbor counts, new commands, progress, dependencies, large-log runs and releases.

## Dependencies

FS-052 sample navigation, FS-123 minute comparison, FS-125 scoped counts, FS-129 activity endpoints and verified FS-132 desktop checks.

## Technical Constraints

Add sampleMinuteCount as a nullable decimal string alongside the existing sampleMinute. Keep the target shape unchanged. Reuse the resolved row in minute_target_with_count without another lookup, source read, scan or command. Keep integer precision through presentation.

## Acceptance Criteria

- Show the count of this pattern in the sample minute, including while inspecting context or a specific byte. Exclude other patterns and untimed events. Match the actual scoped results even when samples are interior, reversed or on another timeline page.
- Keep the button name 定位样本分钟. Include the sample minute, time axis and count in its accessible description and preserve the current minute comparison when applicable. Preserve the original sample clock and zone.
- Untimed samples have neither a count nor a target. Keep retired, pending or failed sample loads from showing a stale count.
- Preserve focused navigation, marked evidence and request order. Keep the controls readable in a compact window.

## Test Cases

Unequal interior counts, UTC and log-local timestamps, invalid time, unrelated groups, pre-epoch minutes, large decimal rendering, first and last sample switches, late replies, retry, matching and different scopes, context pages, byte jumps and return to global scope.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs133-nav-2
git diff --check
```

Compare a small Windows WebView2 fixture with the preceding executable. Check real scoped counts, accessibility descriptions, compact geometry, navigation, reader continuity and request sequence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 255 workspace tests, 227 frontend tests, 43 portable driver tests and 116 Windows navigation checkpoints. Two Rust tests and four frontend tests detected the missing counts before implementation.

Compared the preceding and final Windows WebView2 builds at 660×520 on two 48-minute fixtures (62,216 bytes for Spring UTC and 58,924 bytes for Logback local time). Each axis exercised 21 states and two transitions. Of 19 occurrences of the selected pattern, one was untimed. Its file-order samples landed at 00:17 and the previous day's 23:59. The respective counts of 4 and 2 agreed with the scoped rows, distinct from the minute totals of 5 and 4 and the pattern's peak of 8. The button description included the destination in all 38 timed states. Two display-only cases substituted the maximum u64 count. Each axis retained its 32 calls, including a simulated retryable failure. A delayed response, invalid timestamps, context byte 19104 and jumps inside both samples preserved the expected evidence, focus and reader position.

The first build wrapped the global jump button and increased the outer scroll offset by 22 px at 660×520. Tightening compact spacing kept the original coordinates. All 77 resize states and 29 late activity checks passed with the unchanged probes.

## Expected Files

Desktop document adapter and tests, API types, investigation view and frontend tests, styles if needed and this task.

## Risks

Confusing file order with chronological order, showing a bucket total, precision loss, stale sample details or wrapping that obscures the reader.

## Open Questions

None.

## Review Focus

One bounded lookup, matching count and destination, exact decimals, scoped descriptions, sample lifecycle and reader continuity.

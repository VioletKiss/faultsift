# FS-198: Explain desktop analysis capacity limits

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Tell investigators which resource prevented opening a log, its configured limit and how to choose a more suitable local fragment.

## Context

FS-044 uses one generic capacity notice for all four resource limits. File size alone cannot explain when a sparse timeline or the exact pattern table runs out of space. The core already identifies the limiting resource.

## In Scope

Translate the typed failure at the desktop boundary. Use fixed Chinese templates and only the reported unsigned limit. Cover each resource and the allocation fallback at the serialized command boundary.

## Out of Scope

Changing budgets, analysis, progress cadence, picker behavior, automatic splitting, release work and a large-file benchmark.

## Dependencies

FS-044 recovery on the verified FS-197 desktop branch. No dependency changes.

## Technical Constraints

Keep the existing two-field IPC error with kind `other` and a bounded message. Do not expose diagnostics, paths, source coordinates or content. Avoid hard-coded copies of the configured limits. Preserve the single scan, previous session and dismissal behavior.

## Acceptance Criteria

- Distinguish active timeline minutes, distinct minute and pattern pairs, distinct patterns and pattern table bytes. Show each exact limit in its own unit.
- Suggest a shorter time range for the timeline and fewer distinct patterns for pattern budgets. Keep allocation failures separate.
- At 660 × 520 a failed replacement leaves the selected evidence intact. Its alert fits and receives focus. Dismissing it returns focus to Open.

## Test Cases

Check serialized messages for all four typed resources, including non-default limits and an unaligned table budget. Check both allocation paths. Exercise the three cardinality limits with the Windows picker.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs198-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs198-recovery-1
git diff --check
```

Compare the baseline and release with the FS-044 recovery sequence. Use the Spring Boot Modern sentinel with distinct loggers for 16,385 patterns in one minute, one repeated pattern in 100,001 distinct UTC minutes, and 1,000 loggers in each of 500 minutes followed by one in minute 501. Generate each input incrementally. Check the alert, selection, original bytes and dismissal after each replacement. Test the table-byte limit at the Rust boundary without changing the desktop configuration.

Require independent review and green Windows, Ubuntu and frontend CI for the exact pushed commit.

## Local Evidence

The new serialization test failed on the old generic message before the adapter change. The final checks passed, including 279 workspace tests, 419 frontend tests, 95 portable navigation tests, the Windows release build, 176 navigation checkpoints matching the baseline and eight recovery checkpoints across the standard recovery run. All four profile checks passed.

A separate 660 × 520 Windows comparison ran all three replacements in sequence on both builds. The inputs were 1,900,660, 11,600,116 and 58,000,116 bytes respectively. Their digests matched across runs. The baseline repeated one generic message. The final build showed 16384 distinct patterns, 100000 active minutes and 500000 distinct pairs as the corresponding limits. Each notice fit, took focus, retained the original selection and highlighted bytes, and returned focus to Open on dismissal. All twelve checkpoints passed per build. All six fixtures in each run allowed an exclusive open and byte lock after exit.

The byte budget was checked with a typed 1048579-byte failure at the IPC boundary. The GUI comparison did not force this limit or measure large-file performance.

## Expected Files

Desktop command error adapter, its Rust tests and this task record.

## Risks

Untimed patterns, sparse minutes and repeated matches have different counting rules. An allocation failure does not imply a configured limit was reached.

## Open Questions

None.

## Review Focus

Resource semantics, units, bounded disclosure, IPC compatibility and preservation of ready evidence.

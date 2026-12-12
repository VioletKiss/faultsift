# FS-041: Windows desktop reads for large logs

- Status: Implemented
- Owner: Codex
- Roadmap stage: M6 follow-up
- Related ADRs: [0003](../adr/0003-large-file-byte-access-strategy.md), [0008](../adr/0008-desktop-investigation-session.md)

## Goal

Reduce Windows desktop peak working set and cancellation latency for closed large logs without changing investigation results.

## Context

The [RC observations](../acceptance/v0.1.0/low-memory.md) compared different writer conditions. Repeat with closed files throughout and measure the selected backend directly.

## In scope

Use positioned reads for the lifetime of a desktop scan snapshot, including pattern rereads and evidence queries. Compare the current automatic selection with the new choice on Windows. Preserve restrictive sharing when available.

## Out of scope

Changes to parser, timeline, budgets, IPC, UI, cancellation protocol, Linux I/O, automatic selection defaults, new mapping APIs, release packaging and product-wide performance thresholds.

## Dependencies

FS-003/004 snapshot lifecycle and conditional mapping, FS-040 desktop session, existing RC fixtures and UI verifier.

## Technical constraints

Keep the byte API backend-neutral. Retain identity, length, validation, generation, checked offsets, 64 KiB scan windows and bounded views. No size guessing, second snapshot for evidence, cache flushing, production backend override or new unsafe code.

## Acceptance criteria

- [x] On eligible Windows files the desktop uses buffered reads and retains stable sharing. Default callers still map. Empty inputs and existing writers remain supported.
- [x] Reopening preserves the policy with a new generation. Test the view bound, exact bytes, stale detection and sharing lifetime.
- [x] Compare interleaved release builds under identical writer conditions at 4 and 36 GiB. Report actual backend, open duration, sampled host and tree peaks, available memory, and click-to-recovery latency. Show lower host working-set peaks and median cancellation times at both sizes.
- [x] Check each successful open against the generated time buckets, counts and first/last evidence including offsets beyond 4 GiB. Confirm a pending scan and fresh access to the prior session after each cancellation.

## Test cases

Eligible file, existing writer and growth, empty file, binary bytes, oversized view, reopened snapshot, cancellation during replacement, late multi-page exception and EOF without newline. Retain existing automatic mapping and Linux coverage.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo check -p faultsift-file-access --benches
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Run the Windows comparison documented in [the measurement record](../acceptance/v0.1.0/windows-reads.md). Independent review and exact-commit Windows, Ubuntu and frontend CI are required.

## Expected files

File access options, Windows selection and tests, desktop Rust adapter and tests, supporting acceptance driver, evidence and documentation.

## Risks

Mapped pages count toward working set. Compare private bytes separately. Keep OS caches intact and alternate build order. Active writers retain the existing limitations of metadata-based validation.

## Open questions

None for this task.

## Review focus

Check that the scan path never creates a mapping, keeps compatible locking and fallback semantics, and that the comparison measures real desktop behavior under matching conditions.

# FS-241: Confirm source sample coordinates

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep invalid sample line numbers and segment counts out of the original evidence and its jump controls.

## Context

The reader checks sample byte bounds, highlights and clocks. The same reply also supplies two line labels rendered directly and a last segment index used for navigation. Malformed labels can interrupt rendering. A plausible but inconsistent index can hide the true last segment or offer an impossible destination. Checking types alone would miss those errors. The exact sample interval already supplies constraints for both values without another file read.

## In Scope

Validate global sample coordinates on both source paths using the existing desktop boundary and manual retry. Exercise valid extremes, malformed replies and recovery. Align only affected mock coordinates with the host contract.

## Out of Scope

Current page geometry and alignment checks, page-edge and line-continuation flags, counting newlines, validating actual event membership, changes to Rust or IPC, new UI, dependencies, large logs and release work.

## Dependencies

FS-059 full sample interval, FS-075 retry, FS-220/221 source validation, FS-238 highlights and verified FS-240.

## Technical Constraints

Use exact decimal u64 inputs and integer arithmetic with fixed work per response. Physical lines occupy at least one byte, including empty terminated lines. The last included byte determines the nominal 8 KiB segment, independent of UTF-8 boundary adjustments. Do not add a cache, scan, copy, command or render-time validation. Preserve the 200 ms open interval.

## Acceptance Criteria

- Accept ordered canonical positive u64 first and last line strings, inclusive. There cannot be more preceding lines than bytes before the sample, or more included lines than sample bytes. Preserve the original decimal text.
- Require the numeric zero-based last segment to match the full sample interval exactly, including lengths 8192 and 8193, offsets above Number precision, context-only pages and the u64 maximum. Do not derive it from local bytes or clipped highlights.
- On contradiction, hide the evidence, line labels and segment actions. Exit loading and offer the existing safe retry. Preserve session, sample, mode, scope and the exact query or byte target. Do not replace a new selection with an obsolete failure.

## Test Cases

Malformed and reversed lines, impossible counts, above-safe-integer values, wrong-type or inconsistent segment, exact boundaries, prior context, UTF-8 adjustment, relative and absolute retry and supersession.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs241-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs241-recovery-1
git diff --check
```

Compare Windows builds with the 47,337-byte FS-238 fixture at compact and split widths. Intercept individual replies after real reads, check failures, exact retry arguments, recovered line labels, segment count, bytes and focus. Compare fixture hashes and verify exclusive locks after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The old reader exposed line zero on both read paths. The new cases exercise 12 invalid replies per path, exact retries, supersession, the maximum line number and an adjusted UTF-8 split. The CRLF test now crosses two full 8192-byte boundaries. All commands above passed with 540 frontend tests, 113 portable checks, 199 unchanged Windows observations and eight recovery checks. Seven navigation hashes matched with 14 exclusive locks.

A local boundary sweep over both read paths used 3,320 valid and 23,240 invalid inputs, including lengths near multiples of 8192, offsets around 2^53 and the u64 limit. All decisions matched with one call per input.

Ten paired Windows runs at 660, 691 and 960 pixels wide compared FS-240 (13b27544) with FS-241 (0c576520). Two object-valued line fields blanked the old window. Eight other alterations exposed incorrect labels or segment controls, including 21 segments for a three-segment sample. All ten candidates kept the selection and offered manual retry without publishing the bad evidence. The identical query recovered the correct bytes, highlight, line labels, three segments and reader focus, including the absolute jump to byte 22323. All 20 input hashes and exclusive locks passed.

## Expected Files

Desktop API, interaction tests and this task.

## Risks

Rounding an offset, treating the exclusive end as included, using a local line count, or rejecting a valid page with adjusted UTF-8 boundaries.

## Open Questions

None.

## Review Focus

Check the Rust sample coordinates, line conventions, bounded work and both read paths. Keep the existing navigation and retry assertions.

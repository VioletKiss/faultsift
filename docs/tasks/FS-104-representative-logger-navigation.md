# FS-104: Verify a representative logger at its source

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish patterns with identical bounded logger previews and verify the start or end of the representative logger in the original evidence.

## Context

The exact logger participates in pattern identity. Variable Logback and Log4j2 fields can differ beyond the first 96 bytes. Displaying more log bytes in every row adds reads and still leaves ambiguous prefixes. The first sample already retains the exact field. Reuse its coordinates, the current page and the existing bounded byte lookup, following FS-069.

## In Scope

Expose the first logger range and a clipped page span. Distinguish truncated logger rows with their original starting byte. Show the range and explicit start and end links in the reader. Preserve text and hex navigation, focus, visible direction controls and error recovery.

## Out of Scope

New commands or dependencies, profile or grouping changes, preview limit changes, new reads to prepare previews, entire field transfer, searching for strings, indexing last sample fields, progress changes and large-file benchmarks.

## Dependencies

FS-069 representative message navigation, FS-085 preview controls, FS-101 selection activation and FS-103 failure handling. Continue the verified desktop branch.

## Technical Constraints

Use only retained first-event coordinates. Each pattern row carries loggerRange with exact decimal start, exclusive end and truncated based on the 96-byte cap, or null for an absent or empty range. Evidence carries loggerSpan with page-local start and exclusive end only at the intersection with the selected first sample, otherwise null. Preserve the existing message and class shapes, original page bytes and UTF-8 alignment. No additional file accesses, retained pages or per-event state.

## Acceptance Criteria

- Two equal displayed prefixes from different long loggers remain distinct through the first logger byte shown in each row. Explicitly identify preview truncation. A genuine trailing ellipsis within the cap is not marked truncated. Preserve direction warnings and existing group counts.
- Show the first logger range and links only when present. Go to the leading or final byte's page in the first sample, even from Last. Focus the source and reveal the correct end of the annotation. Preserve text or hex mode. Clear an unrelated byte marker.
- Reuse an already loaded first-sample page. Otherwise submit one source_at_byte request using the exact decimal start or end minus one, including offsets beyond JavaScript safe integers. Keep retry, obsolete response and changed-session handling intact.
- Annotate only the logger bytes, excluding unrelated framing and Spring padding. Keep message and class annotations, byte targets and native selections accurate. Do not annotate unrelated context or the last sample.

## Test Cases

Long common prefixes, a repeated group, split multibyte scalar, logger beyond the first page, malformed input, direction controls, LF and CRLF, last sample, a legitimate ellipsis, invalidated reads, decimal offsets, source selections and compact layout.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs104-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs104-recovery-1
git diff --check
```

Use synthetic Logback and Log4j2 logs in packaged Windows WebView2. Compare identical previews on the old build, then verify distinct source coordinates, exact text and hex spans, keyboard jumps and selected edges within the viewport. Include a compact window and an additional width. Check request counts using controlled tests. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Workspace formatting, strict Clippy, workspace tests, frontend formatting, lint, type checking, 153 frontend tests, 26 portable driver tests, both builds and diff checks passed. Four additional Rust tests cover range serialization, large coordinates, clipping and Spring padding.
- On FS-103, the first two groups had identical logger and message previews in both fixtures. The Logback file used CRLF and 86,466 bytes. The Log4j2 file used LF and 86,462 bytes. The two long loggers start at 9,348 and 38,120 in Logback, or 9,348 and 38,119 in Log4j2. Each new run used the same input hash as its baseline.
- The updated executable passed 35 WebView2 checks each at 660 × 520 (Logback) and 691 × 650 (Log4j2). Checks covered adjusted boundaries around 界 and 𠮷, an exact 96-byte logger ending in a literal ellipsis, visible direction warnings, start and end jumps in both modes, returning from Last, a reverse selection across fields and clearing a byte marker. The same executable passed 67 navigation checks, eight recovery checks and four format fixtures.

## Expected Files

Desktop document adapter and tests, TypeScript API, reader and pattern UI, CSS, frontend tests and this task.

## Risks

Confusing logger prefixes with complete fields, selecting the last occurrence, using display text for offsets, introducing duplicate reads or disturbing adjacent spans and selection offsets.

## Open Questions

None.

## Review Focus

Bounded metadata, accurate representation and clipping, decimal coordinates, preserved selection and error semantics, and compact visibility.

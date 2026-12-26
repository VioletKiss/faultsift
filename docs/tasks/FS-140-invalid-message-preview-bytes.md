# FS-140: Identify invalid UTF-8 in first-sample message previews

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish a literal replacement character from an invalid UTF-8 sequence in a representative message before opening the source page.

## Context

Lossy decoding can render different messages identically. Page-level UTF-8 findings describe the currently visible original bytes and may include unrelated context. They cannot describe a first-sample preview, especially while looking at a different occurrence.

## In Scope

Return the absolute offset of the first invalid sequence in the actual decoded message preview, when present. Show it in the pattern button and first-sample message detail. Preserve all existing text, field ranges and original evidence navigation.

## Out of Scope

Changing parser or grouping semantics, validating unshown bytes, diagnosing encodings, modifying logger or class presentation, adding actions, scanning more data, new dependencies, large-log runs or releases.

## Dependencies

Verified FS-139. Keep FS-057 page diagnostics, FS-069 message ranges, FS-085 direction labels and FS-139 truncation markers independent.

## Technical Constraints

Derive the first invalid byte from the existing boundary-adjusted buffer of at most 192 bytes. No extra file reads or queries. Keep the usual pattern reply unchanged on valid input. Use an optional decimal string messageInvalidByte on the group, without numeric coercion in JavaScript. Preserve the 20-row limit, exact source bytes and first global representative for scoped results.

## Acceptance Criteria

- Show a visible, accessible first-sample message preview warning with an exact zero-based absolute byte offset, including large offsets. Keep it distinct from the original page's own notices, logger and exception hints.
- A literal U+FFFD, an absent or empty message, a valid scalar crossing the cap and invalid bytes only outside the preview produce no preview warning.
- Handle invalid starts, multibyte prefixes, repeated invalid sequences, incomplete tails, simultaneous truncation and direction controls. Use the first malformed sequence, never the rendered glyph or a UTF-16 index.
- Preserve scoped selection, counts, last-sample navigation and keyboard focus. Check compact and two-column layouts.

## Test Cases

Compare literal and malformed messages with matching lossy text. Check actual serialized offsets against synthetic bytes. Include a repeated pattern across minutes and an offset above Number.MAX_SAFE_INTEGER in UI tests.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs140-nav-1
git diff --check
```

Compare small synthetic input on the preceding and current Windows builds. Check visible and accessible warnings, original bytes, layout and request counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 257 Rust workspace tests, 256 frontend tests, 46 portable driver tests and 124 Windows navigation checkpoints. Two new Rust tests and two frontend tests first reproduced the missing metadata and warnings.

A 1,985-byte Spring log containing 11 events in eight groups reproduced the ambiguity on FS-139. The new build flagged message bytes 109, 338, 1233 and 1336. A literal replacement character, an empty message, a valid four-byte character crossing the cap and an invalid byte at position 193 of its message stayed unflagged. At 660×520 and 691×520 the 12 row warnings and 16 detail warnings fit and appeared in the accessibility tree. All 22 selections kept the expected row visible and focused. All 28 source pages matched the original bytes, including six last samples. The 60 requests after opening matched FS-139 in order and parameters. The large decimal offset was tested in the frontend with a simulated response.

## Expected Files

Desktop document adapter and Rust tests, UI API types, investigation view, styles, frontend tests and this task.

## Risks

Mislabeling a valid glyph, using a context or last-sample position, exposing offsets outside the preview, or hiding a number in a narrow column.

## Open Questions

None.

## Review Focus

Byte provenance, truncation boundaries, bounded work, accessible names and independence from page-level diagnostics.

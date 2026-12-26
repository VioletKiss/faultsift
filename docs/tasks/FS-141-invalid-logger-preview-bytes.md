# FS-141: Distinguish malformed logger previews from literal characters

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Show which representative logger preview contains invalid UTF-8 and where it first occurs in the file.

## Context

Logger bytes contribute to pattern identity. The Log4j2 fixture in FS-140 has an eligible logger beginning with an invalid byte. Decoding it for display can produce the same name as a valid logger containing U+FFFD. Neither the message diagnostic nor the first invalid sequence on a source page identifies this field reliably.

## In Scope

Expose the first invalid byte of the displayed logger prefix in pattern rows and in the first-sample logger detail. Keep the message preview finding independently visible in the same row and its own detail.

## Out of Scope

Parsing and eligibility rules, grouping, encoding detection, class formatting, navigation changes, additional dependencies, release work and large-log runs.

## Dependencies

Build on verified FS-140 and reuse its bounded preview decoder and FS-104 ranges.

## Technical Constraints

Use the already decoded boundary-adjusted prefix of at most 96 bytes. Return the optional loggerInvalidByte as an exact decimal string on Group only if affected. Keep the 20-row page limit and preserve the other fields. No new reads, commands, requests or per-event state.

## Acceptance Criteria

- Distinguish matching rendered names in a button's visible and accessible text. Label the first sample, logger preview and its exact first invalid byte. Never infer this from the displayed characters.
- A literal U+FFFD, a valid scalar spanning the cap and damage beyond the preview do not trigger a warning. Preserve field truncation and direction indicators.
- Keep logger and message findings separate in one row and in the reader, including while viewing the last sample or a later minute. Keep original bytes and page-level warnings intact.
- Keep the labels readable and focus visible in narrow and two-column views. Preserve large offsets without rounding.

## Test Cases

Logback and Log4j2, invalid first and later bytes, multiple invalid sequences, multibyte prefixes, equal visible loggers, simultaneous field warnings, byte 96 vs 97, crossed minutes, a simulated large decimal offset and a literal replacement character.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs141-nav-1
git diff --check
```

Compare FS-140 with this build on synthetic Windows inputs. Check visible and accessible names, source bytes, request counts and field-specific details. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All checks passed, including 258 Rust workspace tests, 258 frontend tests, 46 portable driver tests and 124 Windows navigation checkpoints. The new assertions reproduced two missing logger offsets in Rust and three missing UI labels before the fix.

A 1,220-byte fixture for each of Log4j2 and Logback produced eight groups from 11 records. On FS-140 two distinct logger byte strings produced identical names visually and in the accessibility tree. Both new runs correctly identified the logger offsets 37, 172, 752, 814 and 883. Each run checked 22 focused rows at 660×520 and 691×520, 14 logger and six message row warnings, 18 logger and eight message detail warnings and 28 source responses including six last samples. Both formats kept the 60 requests after opening, their parameters and the returned source bytes identical to the matching baseline. The offset above Number.MAX_SAFE_INTEGER used a simulated frontend response.

## Expected Files

Desktop document adapter and tests, frontend group type, investigation view, styles, frontend tests and this contract.

## Risks

Confusing message or nearby source findings with the logger, clipping a long label or moving the global representative to a filtered minute.

## Open Questions

None.

## Review Focus

Reuse of existing bounded decoding, optional fields, exact offsets and independent labels.

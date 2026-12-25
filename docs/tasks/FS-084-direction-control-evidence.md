# FS-084: Identify direction controls in original evidence

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let an investigator verify the stored order of bytes when invisible Unicode direction controls may affect how an original log page looks.

## Context

The current UTF-8 notice catches invalid sequences. A direction control can be a valid scalar. Modifying the decoded text or reconstructing offsets from that text could change the evidence or misidentify a byte after invalid input. Report the first control in the existing bounded response and use the exact byte locator.

## In Scope

Page-local presentation metadata and an independent reader notice with a hex jump. Identify the 12 Bidi_Control code points in the [Unicode 17 property list](https://www.unicode.org/Public/17.0.0/ucd/PropList.txt). See [UAX #9](https://www.unicode.org/reports/tr9/) for the display semantics.

## Out of Scope

Whole-file detection, character replacement, changing pattern identity, previews, parsing, encoding policy, declaring content malicious, looking for all invisible characters, scanning additional pages or adding commands, permissions or dependencies.

## Dependencies

Continue verified FS-083. Preserve FS-057 invalid UTF-8 semantics, FS-066 byte offsets, FS-079 values and FS-080 single-byte steps.

## Technical Constraints

Inspect only the existing adjusted evidence bytes in Rust (at most 8195 bytes). Use constant additional space. Keep the first invalid UTF-8 byte independent of the first direction control. Send only the latter's page-relative byte index and scalar value in an optional record. Use BigInt to derive the file address. Do not change text or hex content or issue an extra read.

## Acceptance Criteria

- Recognize exactly U+061C, U+200E–U+200F, U+202A–U+202E and U+2066–U+2069. Ignore ordinary RTL letters, unrelated formatting marks, escaped ASCII and malformed lookalikes. Preserve byte positions after invalid input and across adjusted boundaries. Report the first control only.
- Clearly explain the possible effect on reading order for this page, show a visible U+ code, zero-based file byte offset and sample membership. Keep any invalid UTF-8 notice independently usable. Do not emit the invisible control itself in the notice.
- Reveal its first byte in hex without another query, preserving scope, sample and highlights. Support repeated location, single-byte steps and returning to unmodified text. Clear obsolete notices during loading, failures, navigation or session changes. Preserve exact addresses above the JavaScript safe integer range.

## Test Cases

All listed code points, byte zero, valid non-Latin text, adjacent excluded code points, multi-byte prefixes, two controls, invalid sequences before and after, split nominal edge, sample and context, retry, obsolete responses and compact desktop layout.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs084-nav-1
git diff --check
```

Verify a small Windows binary fixture at 660 × 520 and 691 × 650 against the original bytes, including an adjusted page boundary and simultaneous notices. Require independent review and full-commit Windows, Ubuntu and frontend CI.

All 246 Rust tests, 96 frontend tests and 15 driver tests passed. The release build passed 37 standard checks and 38 checks per window on a 46,000-byte fixture. U+061C at offset zero and U+202E at the adjusted edge 8,221 were located exactly. U+200F at 33,827 changed from context to selected evidence when switching samples. Tests verified ordinary multilingual text without notices and independent notices after malformed bytes.

## Expected Files

Desktop document adapter and tests, typed frontend API, reader, style, frontend tests and task record.

## Risks

Wrong bytes near invalid sequences, incorrect absolute arithmetic, false positives in multilingual logs, misleading text, stale notices and an oversized response.

## Open Questions

None.

## Review Focus

Detection scope, byte identity, valid and invalid boundaries, memory and independence of the two notices.

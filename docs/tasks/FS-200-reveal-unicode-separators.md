# FS-200: Reveal Unicode separators in previews and basenames

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish a plain word space from a visually similar separator in a pattern or displayed filename. Locate the first affected character in either preview at its exact original byte.

## Context

A non-breaking space in place of a plain space can split an otherwise identical pair of patterns under ADR-0006. The existing FS-184, FS-185 and FS-195 annotations leave both looking the same, with no direct jump to the different bytes. The display rules are shared by logger, message, reader headings and basenames.

## In Scope

Extend the existing special character notation and first-special metadata to non-ASCII Unicode separators. Apply one consistent display rule to preview fields and displayed basenames throughout opening, recovery and investigation. Preserve the existing code point and field notation.

## Out of Scope

Changing paths, grouping, parsing, Unicode normalization, page contents, raw source, the picker, budgets, IPC shape, sampling or release work. No attempt to identify all Unicode lookalikes.

## Dependencies

Verified FS-199 desktop branch. Reuse FS-185 first-sample byte actions and FS-195 basename display. No new dependencies.

## Technical Constraints

The new set is U+00A0, U+1680, U+2000 through U+200A, U+2028, U+2029, U+202F, U+205F and U+3000. Keep the previous 68 special characters. ASCII space and Tab retain their existing dedicated treatment. Use the existing aligned 96-byte logger and 192-byte message buffers, preserving the first original special offset through malformed UTF-8. No extra scan, state, requests or inspection of omitted bytes.

## Acceptance Criteria

- Distinguish each new separator from an ordinary space and from literal code labels in the bounded fields. Keep existing direction, joiner, bracket, Tab and word-space behavior.
- Preserve field-specific counts in accessible names. Keep basename labels consistent across pending, ready and recovery states, without modifying filesystem paths.
- Provide the first actual special character per preview in original byte order. Preserve malformed and direction coordinates, truncation and exact decimal offsets. Local jumps reach the leading hex byte without a new read.

## Test Cases

All 18 additions and prior characters, repeated and mixed separators, literal labels, malformed prefixes, edge-aligned caps, offsets above 2^53, ordinary text, both fields, both scopes and basename states.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs200-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs200-recovery-1
git diff --check
```

Compare Windows builds on a small synthetic Logback fixture at 660 × 520 and 691 × 520 via the picker. Inspect actual field labels and navigation, first-sample evidence and IPC. Include a real basename containing a non-breaking space. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Three targeted Rust checks and five targeted frontend cases exposed missing annotations or locations on FS-199. All final checks passed, including 280 Rust workspace tests, 425 frontend tests, 95 portable tests, 176 Windows navigation checkpoints matching FS-199, eight recovery checkpoints and four profiles. A local cross-check of every Unicode scalar value found identical Rust and frontend membership for all 86 special characters.

The 1,192-byte Logback fixture used 20 rows with the same separator in Logger and message. The controls were an ordinary space and a literal 〔U+00A0〕. On FS-199 the plain and non-breaking space variants of disk full both measured 39.390625 CSS pixels and had no jump action. Both window sizes on the final build showed the expected labels and accessible names in the global and minute lists. Per window, 40 keyboard selections matched the original text and both highlighted fields. All 72 local jumps reached the correct leading hex byte with focus and without IPC. Each baseline and final run made 40 source requests.

The native picker opened a U+00A0 basename for the ready view and an empty U+202F basename for recovery. Controlled U+202F progress replies checked the label, tooltip, focus and cancellation between the two real opens. The four data inputs retained identical hashes and all eight files allowed exclusive locking after exit. These checks do not benchmark large scans.

## Expected Files

Shared desktop display helper, desktop Rust preview metadata and tests, frontend tests and this contract.

## Risks

Mismatched Rust and frontend character sets, over-labeling common word spaces, changing the real file name, shifting offsets after damaged bytes or losing other preview warnings.

## Open Questions

None.

## Review Focus

Character coverage, consistent field and filename display, first-byte semantics, evidence fidelity and bounded work.

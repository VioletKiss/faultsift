# FS-266: Identify invisible operators in previews

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish patterns and displayed log names that differ only by an invisible operator, then locate its original bytes in the first sample.

## Context

ADR-0006 preserves these bytes in ordinary text. FS-200 already labels unusual spaces and the word joiner. The four adjacent [Unicode invisible operators](https://www.unicode.org/reports/tr25/tr25-17.html) can also leave distinct patterns looking identical. Treating every formatting character as special would disrupt joined scripts and emoji.

## In Scope

Use the existing special character labels for U+2061 through U+2064. Include both previews, the first-sample header and message detail and the shared basename display. Expose the first affected character through the current preview navigation.

## Out of Scope

New categories beyond those four values, parsing or grouping changes, path normalization, altering original text or hex, extra scans, new IPC fields, dependencies, large logs and releases.

## Dependencies

FS-184 preview display, FS-185 special byte jumps, FS-195 filenames, FS-200 separators, FS-253 target validation and verified FS-265.

## Technical Constraints

Keep both special character sets identical. Reuse the current Rust pass over the aligned 96-byte logger and 192-byte message previews. Use original byte coordinates, retain exact decimal offsets and keep direction and malformed byte metadata independent. No change to the file path, 200 ms progress sampling, caps or query counts.

## Acceptance Criteria

- Distinguish all four values in visible and accessible fields from plain text and literal code labels. Keep consistent basename labels in progress, ready and recovery states. Preserve the prior 86 special characters, Tab, joiners, emoji and direction handling.
- Report the first real special character per field in byte order through malformed prefixes and aligned cuts. Ignore excluded bytes. Both global and minute results must support direct first-sample navigation to the exact leading byte, with no new read when local.
- Preserve original evidence, keyboard focus, grouping and counts. Keep feedback usable at compact and split window sizes.

## Test Cases

All four operators, ordinary counterparts and literal labels, mixed controls, joiners, malformed UTF-8, large offsets, truncation, both scopes, real basenames and original highlight and byte values.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs266-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs266-recovery-1
git diff --check
```

Compare the Rust and frontend classifications over all Unicode scalar values. Use a small Logback fixture on Windows to compare builds, inspect actual names, labels, accessibility tree, raw samples, focused byte markers and calls. Check input and executable hashes and exclusive locks. Require independent review and exact-commit CI.

## Local Evidence

All listed commands passed on Windows. Before the fix the focused Rust checks failed on the new cases and two frontend cases failed. Afterward 14 Rust preview checks, 17 focused frontend cases, the workspace suite, 651 frontend tests and 125 portable driver tests passed. A local differential check compiled the actual Rust predicate and compared it with the frontend expression for all 1,112,064 Unicode scalar values. Both identified the same 90 values. A comparison with FS-265 confirmed only U+2061 through U+2064 were added.

Windows WebView2 at 660×520 and 691×520 used a 366-byte six-event Logback file, comparing plain PayX / diskfull, each operator inside both fields and a literal U+2063 label. In each scope the original four operator variants measured exactly like the plain pair (29.86 / 36.22 px rounded). The candidate distinguished them in the rows and accessibility tree, kept original sample text for all 24 selections and focused the leading e2 at the correct offset on all 32 local jumps. Each layout still issued 12 source page requests for 12 selections and no extra call per jump. Real filenames with U+2063 and U+2064 worked in ready and empty states. A controlled pending replacement showed the labeled name, requested it only on the first poll and preserved the previous selection on cancellation.

All 207 navigation records matched FS-265 and the 8 recovery checks passed. Checked executable and input hashes and exclusive access to the 8 focused and 16 navigation inputs. No large-log run or performance claim.

## Expected Files

Desktop document adapter and tests, shared preview formatting, App tests and this task.

## Risks

Altering joining behavior, hiding literal text, introducing different classifications across the bridge or deriving offsets from transformed previews.

## Open Questions

None.

## Review Focus

Narrow membership, first real byte, lossy prefixes, literal escaping, unchanged original evidence and bounded processing.

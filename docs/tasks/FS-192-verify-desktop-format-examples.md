# FS-192: Verify the displayed log examples against the desktop parser

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Catch an example that no longer matches its real desktop profile in ordinary frontend and Rust CI.

## Context

FS-190 and FS-191 checked the displayed examples through WebView2 and the native picker. Their frontend tests compare against literal text. Independent Rust tests use other inputs. A common test-only fixture lets the existing CI jobs verify the same bytes on both sides without a new tool or a GUI runner.

## In Scope

Move the four independent one-line expectations into a single synthetic text fixture. Compare each displayed line and selected profile on both screens with the corresponding case. Pass each fixture row through the real desktop document adapter with its explicit profile, then check the timeline, pattern and source sample.

## Out of Scope

Production imports of test data, parser and UI changes, new configuration, dependencies, workflow changes, alternate file formats, additional desktop commands or release work.

## Dependencies

Verified FS-191, existing Vitest and desktop Rust tests, existing per-profile and no-headers coverage.

## Technical Constraints

Keep the independent fixture under desktop tests, in selector order. Handle LF and CRLF checkouts. Remove only row terminators. Preserve every space in the example. Reject a missing or extra row. No runtime data path from the parser to UI tests or from UI tests to Rust production code.

## Acceptance Criteria

- Both frontend disclosure paths compare all four labels, selection values and the exact code content against the shared rows. Preserve the existing keyboard, lifecycle and command-count assertions.
- In Rust, parse the same four examples with LF, CRLF and no terminator. For each, check the selected profile and time axis, exactly one event, one WARN at the expected minute, one matching pattern, logger and message, and the complete original sample bytes and range.
- Keep existing independent parser fixtures and the original UI examples unchanged. No new runtime or CI dependencies.
- Demonstrate that the checks catch a changed example with a reversible local negative control.

## Test Cases

Modern (UTC), Classic, Logback and Log4j2 (local), duplicated spaces on the correct side of WARN, timestamp punctuation, 12 profile and line-ending combinations. Exercise an altered spacing case locally, then verify the restored fixture.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs192-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs192-recovery-1
git diff --check
```

Require independent review and Windows, Ubuntu and frontend CI on the exact pushed commit. Compare desktop navigation and recovery with FS-191 and verify unchanged frontend production assets.

## Local Evidence

All listed local commands passed, including 278 Rust tests (excluding filtered child runs), 396 frontend tests and 94 portable navigation tests. All 12 combinations produced the expected minute, WARN, pattern, sample bytes and selection. The frontend JS and CSS hashes matched FS-191. The rebuilt desktop matched all 170 prior navigation checks and passed eight recovery checks and all four native profile cases.

For a negative control, remove one space after WARN in the Logback row. Both frontend examples failed their exact-text check. The adapter returned zero groups instead of one. Separately removing the final row and appending a duplicate final row caused the row-count checks to fail on both sides. Converting the fixture itself to CRLF passed on both sides. The original 303-byte LF fixture was restored and its hash verified before full verification.

## Expected Files

- apps/desktop/src/test/profile-examples.txt
- apps/desktop/src/App.test.tsx
- apps/desktop/src-tauri/src/tests.rs
- This task spec

## Risks

A fixture sourced from production would let an accidental edit change both sides of an assertion. Normalizing internal whitespace would hide a layout regression. Truncating a paired iteration could silently skip a missing row.

## Open Questions

None.

## Review Focus

Fixture independence and cardinality, exact line bytes, profile ordering, real adapter evidence, cross-platform checkout and unchanged production behavior.

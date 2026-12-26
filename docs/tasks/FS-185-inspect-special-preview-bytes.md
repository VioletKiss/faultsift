# FS-185: Inspect the first special character in each pattern preview

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Go from a marked logger or message preview to the first byte of its first special character in the original sample.

## Context

FS-184 shows nonprinting characters as code points. A long field, damaged UTF-8 or inspecting another occurrence can make the corresponding bytes difficult to locate. FS-147 already supports exact jumps to direction controls. A direction control, a malformed byte and a special character can all occur in the same preview.

## In Scope

Report the first FS-184 special character in each bounded first-sample preview, separately from direction and encoding metadata. Provide an explicit action in each affected field detail using the existing original-byte navigation.

## Out of Scope

Searching beyond previews, jumping through every occurrence, changing grouping, source notices, file handling, per-event data, whitespace annotations or direction rules. No extra reads to construct previews, IPC commands, permissions, dependencies, progress changes, large-file runs or release work.

## Dependencies

FS-104 header ranges, FS-142 encoding actions, FS-147 direction actions, FS-183 byte detail and verified FS-184 preview labels.

## Technical Constraints

Read only the already loaded UTF-8-aligned 96-byte logger and 192-byte message prefixes. Use original bytes to identify offsets through malformed chunks. Use one bounded traversal for both kinds of controls and constant extra state. Each optional loggerSpecial or messageSpecial contains a decimal string offset and numeric codePoint. Omit absent values. No changes to the existing direction field shapes, 20-row pages or nominal 8 KiB evidence pages.

## Acceptance Criteria

- Report only the first actual Cc character other than Tab, U+00AD, U+200B, U+2060 or U+FEFF inside each supplied preview. Respect both caps. Ignore literal labels, joiners, omitted text and malformed fragments. Preserve concurrent invalid and direction offsets.
- Offer one keyboard and pointer action per affected detail. Name the field, first sample and code point. Keep actions out of row buttons. Do not infer a target from text. Keep direction and invalid-byte actions working.
- Focus and mark the leading byte in the first sample's hex evidence. Preserve minute, group and adjacent steps. Repeating a local jump performs no requests. Request exactly one first-sample lookup from a different page or last sample. Preserve retry, supersession and focus behavior.

## Test Cases

Verify all 68 code points, including NUL, neighboring controls, invalid bytes, repeated controls, literal markers, aligned caps and a nominal source cut. Use exact offsets above 2^53. Test scoped and global rows, first and last samples, error recovery and stale results.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs185-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs185-recovery-1
git diff --check
```

Compare FS-184 and the updated Windows build on small synthetic fixtures. Check both fields and actions, coordinates, source bytes, focus and requests in compact and split layouts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 277 Rust workspace tests, 392 frontend tests, 91 portable tests, 166 Windows navigation checks matching FS-184 and eight recovery checks across four formats. Three focused Rust cases and two frontend cases failed before implementation. Coverage includes all 68 target code points, both caps, malformed prefixes, U+0000, simultaneous controls and an offset of 9007199254741001. Retry and replacement cases retain exact addresses above 2^53.

Two 33,502-byte synthetic inputs used Logback and Log4j2. Each repeated six groups at 00:03 and 00:17. Compare global and minute rows at 660 × 520 and 691 × 520. In each profile 32 of 48 field observations contained a special character. FS-184 had no corresponding jumps. The updated build kept all prior row metadata, adding only the two optional fields. Row names and existing warnings matched.

Per profile, 52 keyboard and 48 pointer jumps produced 56 local hits with no requests and 44 single first-sample lookups, including 32 from the last sample. All 148 markers after jumps and adjacent moves were visible and focused in the expected field. All 104 returned source pages matched independently aligned input slices. Each probe input retained its hash and permitted exclusive locking after exit.

## Expected Files

- apps/desktop/src-tauri/src/document.rs
- apps/desktop/src-tauri/src/tests.rs
- apps/desktop/src/api.ts
- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Counting rendered characters can shift the offset. A truthiness check can suppress U+0000. Jumping within a last occurrence or accepting a stale response can display unrelated evidence.

## Open Questions

None.

## Review Focus

Match the FS-184 character set, preserve exact offsets and bounded work, maintain independent controls and verify navigation ownership.

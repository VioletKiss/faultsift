# FS-147: Inspect the first direction control in each pattern preview

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Go directly from an affected logger or message preview to the corresponding direction control in the original sample bytes.

## Context

FS-085 annotates direction controls and FS-145 keeps warnings legible. The first control in an evidence page can be in another field, context or another occurrence. Counting characters in lossy display text would also give the wrong offset after malformed bytes. The first and last samples can lie on different pages and in different minutes.

## In Scope

Provide an optional first-control address and scalar for each affected representative preview. Add an explicit jump in the corresponding detail, using the same marker as the invalid-byte actions. Check both preview caps, coexistence, scoped navigation and recovery.

## Out of Scope

Changing the parser, grouping, preview caps, source notices or encoding, searching outside the displayed prefixes, actions nested in pattern buttons, new IPC commands or dependencies, new scans, large-file benchmarks or release work.

## Dependencies

FS-084 and FS-091 page diagnostics, FS-085 preview annotations, FS-104 logger ranges, FS-140 through FS-142 malformed preview navigation, verified FS-146.

## Technical Constraints

Use the bytes already read for each UTF-8-aligned 96-byte logger or 192-byte message prefix. Share the existing Bidi_Control definition. Only include loggerDirection or messageDirection on the Group when present, with an exact decimal offset and numeric codePoint. Use constant additional space per field, with no extra file reads, per-event state or preview bitsets. Keep the 20-group page and existing nominal 8 KiB source pages.

## Acceptance Criteria

- For each displayed field report only the first actual control, even after malformed bytes or supplementary characters. Distinguish literal labels, ordinary RTL letters, controls spanning or beyond a cap, two affected fields and multiple controls. Keep invalid-byte offsets and original bytes unchanged.
- An affected detail offers a keyboard and pointer action identifying the first sample, field and code. Keep previews readable and free of raw direction controls. Keep the row and page-level actions independent.
- Reveal and focus the leading byte in the first sample's hex view. Preserve group, minute and adjacent navigation. Repeated local jumps issue no requests. Else request exactly one source_at_byte for First with the exact address, including from Last.
- Preserve decimal precision above Number.MAX_SAFE_INTEGER. Retain retry and late-response safeguards and respect deliberate focus changes.

## Test Cases

All supported direction controls, malformed and literal lookalikes, non-ASCII prefixes, cap and source page edges, simultaneous encoding findings, repeated events, two logger profiles, first and last samples, keyboard and mouse, read failure, retry and stale response.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs147-nav-1
git diff --check
```

Compare small native Windows fixtures against the preceding build in single and two-column windows. Verify source bytes and address independently of the UI, focus, selection, active scope and local versus remote calls. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed on Windows, including 262 workspace tests, 265 frontend tests, 49 portable navigation tests and 129 Windows desktop checks. Baseline tests reproduced missing byte positions and detail actions. The Rust cases exercised all 12 controls, both preview caps, malformed input, page alignment and an address of 9007199254740997. The frontend checked local reuse, retry, supersession and focus at 9007199254740993.

The native comparison used two 33,460-byte inputs, Logback and Log4j2, each with six patterns repeated at 00:03 and 00:17. Each profile had 32 affected fields in 48 observations across 660×520 and 691×520, globally and at 00:17. The previous build had no field actions. Both updated runs kept the same pattern results apart from the two optional fields.

Per profile, 52 keyboard and 48 mouse jumps included 56 local hits without calls and 44 single source_at_byte requests, 32 from Last. In 36 jumps the target differed from the first control on the page. All 148 markers after jumps and adjacent steps were visible in the correct field with source focus. All 104 returned source pages matched the input. The first comparison script accounted only for direction controls at a nominal page cut. After also aligning the page end at an ordinary multibyte character, the independently calculated range [8293, 16484) matched the application.

## Expected Files

Desktop adapter and tests, frontend data types, investigation detail and frontend tests, this task.

## Risks

A preview can contain replacement characters before the control. A direction notice for the page can describe a different byte. Reusing a page from the wrong sample could make a valid-looking marker misleading.

## Open Questions

None.

## Review Focus

Source coordinate provenance, UTF-8 boundaries, bounded work, field specificity, jump ownership, focus and races.

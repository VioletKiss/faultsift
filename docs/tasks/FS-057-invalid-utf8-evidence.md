# FS-057: Surface invalid UTF-8 in original evidence

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0003, 0008

## Goal

Tell investigators when the current source page contains invalid UTF-8. Locate the first offending byte in the hex view without losing the selection.

## Context

The text view replaces undecodable bytes with the replacement character. A valid encoded U+FFFD can look identical. Looking for that glyph in a rendered string would produce false warnings and wrong byte coordinates. Validate only the existing bounded source reply in Rust and pass the first error position to the reader. Keep the original bytes unchanged.

## In Scope

One optional page-local byte index in the existing response, a page-specific notice with the exact file offset, and an action that reveals that byte in hex. Preserve the current class and sample annotations.

## Out of Scope

Detecting character sets, transcoding the log, scanning beyond the requested page, enumerating all bad bytes, changing parsing, pattern identity, page sizes, progress sampling or resource limits.

## Dependencies

Build on verified FS-056 with the FS-051 source reader, FS-054 class spans and FS-055 navigation checks.

## Technical Constraints

Use the bytes already read after UTF-8 boundary adjustment, at most 8195 per reply. Use constant scratch space for validation. Keep whole-file coordinates exact with decimal strings and BigInt addition. No new source queries, file reads, plugins or dependencies.

## Acceptance Criteria

- Valid UTF-8, including U+FFFD, NUL and scalars crossing nominal page boundaries, yields no warning. Invalid sequences, isolated bytes and incomplete tails identify the first byte of the first invalid sequence in the displayed page.
- Clearly label the page-local finding and show the zero-based absolute file offset, including offsets beyond the JavaScript safe integer limit. Distinguish invalid context before or after the sample from invalid selected evidence.
- Reveal the byte in hex directly and focus the reader. Repeat without re-reading. Preserve exact hex spacing and bytes, sample and class highlights, selected minute, and the ordinary text/hex toggle.
- Do not display obsolete warnings while loading, after a failed read or after switching samples. Do not let a late source result overwrite the active selection.

## Test Cases

Byte zero, multi-byte prefix, multiple invalid sequences, incomplete EOF sequence, valid U+FFFD, context outside selection, UTF-8 boundary adjustment, very large absolute offset, adjacent pages, retry and sample switching.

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
git diff --check
```

Use small synthetic binary evidence with the Windows release at 660 × 520 and verify the byte offset, marker visibility and exact text/hex bytes inside and outside the selection. Repeat the standard navigation check. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

For the binary check, start with an invalid FF prefix before the first ERROR. Include a literal U+FFFD, NUL and a Chinese scalar starting 8191 bytes into the sample. Insert E2 28 A1 FF at sample offset 22184 and 80 at offset 24576. Follow the long stack with a second sample of the same pattern and a separate INFO ending in truncated F0 9F. Compare the byte ranges, selected sample and both class highlights against the fixture. In hex, the highlighted pair starts at three times the local byte index. Repeat the jump after scrolling away, then switch samples. The Windows run used 37,236 bytes and passed 18 checks plus the 15 standard navigation checks.

## Expected Files

Desktop document adapter and tests, typed API, original evidence view, styles, frontend tests and this task.

## Risks

The first byte is a valid index of zero. Page-local UTF-8 validation cannot be generalized to the entire file. Character positions are not byte offsets. Surrounding bytes can belong to an unrelated event.

## Open Questions

None.

## Review Focus

Accurate first-invalid position, no false positives on valid content, exact rendering, correct scope and no extra reads.

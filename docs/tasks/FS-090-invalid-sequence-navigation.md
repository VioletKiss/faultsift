# FS-090: Step through invalid UTF-8 sequences on the current evidence page

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Verify additional malformed text after the first warning, from the original bytes already in the reader.

## Context

The existing first-invalid notice can leave further corruption within a selected sample hard to find, especially if the first invalid sequence was in context. Counting rendered replacement characters would count valid U+FFFD and lose byte coordinates. Returning an object per invalid sequence or painting thousands of markers would inflate responses and rendering on a binary page. Project one bit per byte from the existing Rust UTF-8 chunk traversal on pages with multiple findings.

## In Scope

Page-local starts of nonempty invalid chunks, a count, navigation in both directions and exact hex targets. Preserve the existing first notice, permanent first marker and independent direction control notice.

## Out of Scope

File-wide analysis, encoding detection, transcoding, categorizing a page as malicious, scanning other pages, new commands or permissions, new dependencies, log or parser changes and additional direction control navigation.

## Dependencies

Continue FS-089. Preserve FS-057 first-invalid recovery, FS-066 exact byte jumps, FS-079 byte descriptions, FS-080 steps and FS-084 direction controls.

## Technical Constraints

Work only on the adjusted page of up to 8,195 bytes. Use one Rust pass through the UTF-8 chunks. Transmit at most 257 u32 words (under 3 KiB as a JSON array) and only for multiple invalid sequences. Bit zero of word zero represents page byte zero. Reuse the current byte target, BigInt absolute addresses and reader reveal behavior. Avoid per-finding elements, offset lists, extra IPC, reads, retained pages or timers.

## Acceptance Criteria

- Count one start for each nonempty invalid portion of a Rust UTF-8 chunk in the displayed page. Preserve the first offset and first direction control even if either precedes later invalid bytes. Valid U+FFFD, valid split scalars and plain text add no findings. Keep the single-error UI unchanged.
- For multiple starts, identify the page count and offer strict previous and next jumps from the confirmed byte or from the first invalid byte when no target is active. Distinguish a byte between starts from a current match. Disable unavailable directions without wrapping or reading other pages.
- Reveal the exact first byte of the chosen invalid sequence in hex with its absolute address, value and sample membership. Preserve first-invalid navigation, original text, exact bytes, existing markers, scope and sample selection. The controls must be keyboard accessible and usable at compact sizes.
- Ignore draft address edits. Retire the previous page's state during pending or failed reads and after sample or session changes. Do not move focus for an obsolete reply.

## Test Cases

Byte zero, positions across word and page boundaries, a two-byte truncated tail, consecutive invalid bytes, valid replacement characters, mixed valid and invalid text, direction controls and exception highlights, worst-case page, context and sample positions, offsets above 2^53, manual byte steps, ends, retry and a late page.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs090-nav-1
git diff --check
```

Run small synthetic Windows binary fixtures at 660 × 520 and 691 × 650. Compare selected bytes and notices with known offsets through repeated jumps and adjacent pages. Check marker visibility, keyboard input, absence of overflow, and unmodified sample content. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The workspace passed 241 Rust tests plus eight child-process checks, 120 frontend tests and 15 driver tests. A worst-case 8,195-byte unit fixture required 257 words and serialized below the 3 KiB bound. A matching frontend stress case retained only the first and current byte markers.

The Windows release build passed the 37 standard checks plus 57 checks per size on a 46,040-byte synthetic log. The previous build lacked the controls on the first multi-error page. The new build stepped between offsets 31 and 32, reached the last of 8,192 consecutive invalid starts, handled four starts on an adjusted 8,195-byte page, and located the two-byte truncated tail at 46,038. The marker at 33,887 moved from context to selected evidence on switching to the last sample. Original text, hex and class spans were checked against the fixture.

## Expected Files

Desktop document adapter and tests, typed API, original reader and styling, frontend tests and this task.

## Risks

Treating every bad byte or replacement character as a sequence, signed bitwise operations at bit 31, stale offsets after page adjustment, extra IPC on dense pages and confusion between the first warning and a later target.

## Open Questions

None.

## Review Focus

Exact chunk semantics, bounded transport and DOM, reader state, stale requests, file coordinates and absence of new reads.

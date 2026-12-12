# FS-066: Locate an exact file byte in the original source reader

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0003, 0008

## Goal

Inspect the byte at a known file offset, keeping its relationship to the current sample and the original pattern.

## Context

A segment number identifies part of one sample. Evidence coordinates are file-relative and context can be many pages away. Linear paging would read all intervening bytes. Computing a page in JavaScript from a nominal size alone can miss the first bytes of a UTF-8 character moved to the next page. Resolve an off-page destination in the same Rust adapter as the reader and return one bounded page with its effective page number.

## In Scope

Exact zero-based byte input, bounded source_at_byte query for destinations beyond the current page, hex highlight and existing source navigation integration. Keep data local and session bound.

## Out of Scope

Text or regex search, line indexing, new pattern analysis, bookmarks, persistence, whole-file passes, changing the open path, adding permissions or dependencies.

## Dependencies

Continue FS-065. Preserve the global sample selection and time, pattern, minute, source ranges, class spans, first invalid byte, navigation and focus handling.

## Technical Constraints

The request carries id, index, sample and offset as a canonical unsigned decimal string. Return { page, evidence } with an ordinary evidence page and a signed page number relative to this sample. Every valid page fits exactly within the JavaScript safe range. Determine the page with checked or widened integer math and bounded UTF-8 boundary probes. Reuse existing session freshness, range and read behavior. No second source payload, scan, list of pages or per-byte elements.

## Acceptance Criteria

- Accept 0 through file size minus 1 with decimal digits only and no leading zeros except zero. Enter and a button submit. Reject malformed, enormous or out-of-range input locally and in Rust. Escape discards edits. Do not truncate invalid input into a valid destination.
- Reveal and focus the exact byte in hex. Label the address and indicate sample or context. The full page and marked sample bytes remain exact. Coincident class and invalid byte indicators keep working. Default text decoding is unchanged when switched back.
- A local jump, including a repeat, issues no request. Other jumps return the correct page with one command, including context before the sample, EOF, partial pages, valid scalars straddling nominal page edges and malformed UTF-8. Preserve all sample metadata. Page buttons continue from that page.
- Changing sample, ordinary navigation or returning to text clears the byte marker. Keep it through reader-to-list returns. A pending or failed read shows no stale evidence. Support retry, do not steal focus after deliberate moves, discard obsolete responses and respect invalidation.
- A compact window and keyboard access remain usable.

## Test Cases

Offset zero and final byte, beyond EOF, u64 extremes, both sides of the anchor, aligned and shifted splits, invalid bytes, classes, same-page and cross-page jumps, retry, lost focus, superseded reads and switching samples.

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

Use small Windows fixtures and actual byte comparisons at compact widths. Check direct jumps across page boundaries, interaction with existing navigation and classes, and repeat standard navigation. Use arithmetic tests for huge coordinates. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

Windows passed 42 checks each at 660 × 520 and 691 × 650 with a 45,876-byte fixture. Compare hex and selected bytes to the original file, including the first byte of a shifted scalar, a malformed sequence, a byte inside each exception class, five pages before the last sample and the last byte of the file. The same build passed 15 standard navigation, 24 pattern-to-reader and 49 keyboard checks. One initial driver connection failed before opening the log due to a rejected WebView debugging port. The isolated rerun used a fresh profile and passed.

Review exposed a trailing newline being stripped by a single-line input. Both WebView text insertion and simulated paste now reject CR, LF and CRLF between digits and a trailing LF. After a rejected edit, Enter cannot submit an earlier draft.

## Expected Files

Desktop query, document adapter, Rust tests, evidence API, reader and styles, frontend tests and task spec.

## Risks

Rounding addresses, truncating pasted input, classifying a shifted UTF-8 lead byte on the wrong page, changing hex spacing and retaining stale addresses.

## Open Questions

None.

## Review Focus

Boundedness, signed arithmetic, session checks, precise bytes and markers, focus, reset behavior and retries.

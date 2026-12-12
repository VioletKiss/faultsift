# FS-069: Trace a pattern's representative message to its original bytes

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0006, 0008

## Goal

Read the available representative preview without horizontal clipping and verify the start and end of the actual first sample's header message, even on a distant page.

## Context

Two patterns can share the visible prefix of a message. A repeated string in the stack is poor evidence of where the header message ends. Expanding every row would disrupt the paged list. Use its existing bounded preview in the selected reader. Follow the representative's retained message range with FS-066 byte positioning to locate either edge. Keep header content separate from line endings, continuations and exception classes.

## In Scope

Message metadata in pattern rows, a clipped first-sample message span in the evidence page, a labeled preview, actions, source highlights and tests.

## Out of Scope

New commands, full messages over IPC, changes to normalization, parser, identity, grouping, preview limits or open performance. No search, last-sample header indexing or new dependencies.

## Dependencies

Continue verified FS-068. Reuse the exact representative coordinates, current 192-byte preview cap, byte lookup, evidence paging and focus behavior.

## Technical Constraints

Return messageRange or null with each group. Use decimal start and exclusive end plus a boolean truncated derived from source length. For a nonempty header message return messageSpan or null in each evidence page, clipped to selected first-sample bytes with page-local indices. Do not read more log bytes to obtain these fields. The first sample's header precedes all exception lines. Preserve the existing class annotations. No work per event or unbounded state.

## Acceptance Criteria

- Show the bounded preview for the first global sample in the reader. Identify its byte range and explicitly distinguish a truncated preview from a genuine trailing ellipsis. Empty or absent messages have no jump or highlight.
- Jump to its first or last included byte in the first sample, switching from the last sample if necessary. Reveal the corresponding edge of the highlighted header content in text or hex without changing the current mode, pattern or minute.
- Use the current first-sample page when possible. Otherwise issue exactly one source_at_byte call with the correct decimal address. Keep ordinary source paging at the returned page. Clear an unrelated targeted byte when following the message.
- Highlight header content only on intersecting first-sample pages. Preserve exact text and hex spacing, selected bytes, existing invalid and targeted byte markers and exception class jumps. No first-message marker in last-sample or unrelated context.
- Support repeated jumps, transient retries and stale read protection. Respect focus changes, compact layouts and keyboard access.

## Test Cases

Very long header field before the message, long message, empty message, literal ellipsis, multibyte boundary, invalid bytes, CRLF and final unterminated line, class and repeated text, large byte coordinates, last-to-first jumps and late replies.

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

Use small Windows fixtures for a multi-page header, exact message and class boundaries, modes, keyboard focus and layout. Repeat the tracked navigation check. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The Windows release passed 19 checks each at 660 × 520 and 691 × 650 on a 58,121-byte fixture. A long bracketed field pushed the message start into the second page. The message ended in the fourth page before CRLF and exception lines. Tests compared text and hex across the shifted UTF-8 boundary and covered an invalid byte, duplicate last occurrence, empty content and a final 192-byte message with a literal ellipsis. The same build passed 25 standard navigation, 24 pattern-to-reader and 42 byte checks.

## Expected Files

Desktop document adapter and tests, evidence and group types, reader and styles, frontend tests, task spec.

## Risks

Showing a representative message as the last sample's message, confusing a literal ellipsis with truncation, including a delimiter or stack line, incorrect precision, duplicated reads and loss of focus.

## Open Questions

None.

## Review Focus

Exact source metadata, boundedness, first-sample scope, clipping, nested highlights, retry and navigation continuity.

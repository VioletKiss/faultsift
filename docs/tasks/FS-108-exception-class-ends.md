# FS-108: Reveal the end of a long or split exception class

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Reach the distinguishing tail of a class token directly from the selected pattern when its preview is incomplete or its source spans pages.

## Context

FS-054 jumps to a class start. An important suffix may still be off screen or several pages away, especially when FS-105 cannot shorten an incomplete preview. Reading longer previews increases work on every results page. The parser's ASCII class grammar permits the same bounded page calculation for both ends without a UTF-8 lookup or a search.

## In Scope

Add an optional last-page destination to the representative primary and deepest cause previews, provide separate keyboard actions when needed and retain the original start links. Cover both page calculations and interaction.

## Out of Scope

Parser, aggregation or preview size changes, new commands, matching by text, last-sample indexing, extra preview reads, new dependencies, progress and benchmark changes.

## Dependencies

FS-012 ASCII class tokens, FS-054 representative links, FS-104 field ends and FS-107 navigation checks.

## Technical Constraints

Derive endPage from the last included byte relative to the first sample, using the existing 8 KiB grid. ASCII tokens cannot be split by a UTF-8 boundary adjustment within the token. The page index for a u64 byte difference fits exactly in a JavaScript number. Omit the field for a complete name on one page. No extra retained pages, per-event fields or calls for annotations.

## Acceptance Criteria

- Supply endPage only for a class longer than 192 bytes or crossing a page. Handle an exclusive end on a boundary, a nonzero sample start and an endPage of zero. Preserve name, page, partial evidence, missing classes and existing start actions.
- For each such class offer a clearly labelled first-sample end action. Keep ordinary short names compact. Reveal the final annotated bytes, even when the class spans many lines, and move focus to the original source unless focus has moved elsewhere. Keep buttons usable at the minimum window size.
- From Last switch to First, preserve minute and text or hex mode, and clear a previous byte marker. Reuse a ready page, otherwise request just the target source page. Preserve retry and ignore superseded responses and focus.
- Preserve the original byte ranges, sample highlight, labels, keyboard actions and annotation of the actual class, including with decoys and repeated events.

## Test Cases

192 and 193 bytes, exact boundary and split, multibyte text preceding a token, huge relative page index, primary and deepest cause, same-page and multi-page long tokens, partial and missing classes, last sample, scoped navigation, retry, stale response, hex and text visibility.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs108-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs108-recovery-1
git diff --check
```

Use small synthetic logs in a packaged Windows WebView2 at compact sizes. Compare with the prior build, check actual key activation and verify terminal text and hex bytes, their positions and visibility, sample selection and scope. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Both new frontend tests reproduced missing end actions on FS-107. The implementation passed formatting, strict Clippy, 250 workspace tests, lint, type checking, 159 frontend tests, 29 portable driver tests, both builds and diff checks. The Rust checks included a first sample ending at the maximum u64 offset.
- Both builds opened the same 61,895-byte Spring Boot Modern fixture at 660 × 520 and 691 × 650. The prior executable had only start links. The 3,000-byte primary token ended below the viewport and the 20,068-byte cause continued across pages. The header repeated the primary. Both samples carried the same class names.
- The new executable passed 23 checks at each size. Enter and Space revealed the final X at byte 6,137 and Q at 28,600, also visible as 58 and 51 in hex. The first sample and the second minute's 1 / 2 count were correct after jumping from Last. Start links, class spans, marker clearing and keyboard focus remained correct. The same build passed 73 navigation checks, eight recovery checks and all four format fixtures.

## Expected Files

Desktop document adapter and Rust tests, TypeScript API, investigation UI and styles as needed, focused frontend tests and this task.

## Risks

An exclusive end could select the following page. A zero page might be treated as absent. A stale response or a repeated class could reveal the wrong occurrence. The beginning of a long wrapped span can be far from its end.

## Open Questions

None.

## Review Focus

Class provenance, arithmetic, bounded reads, conditional presence of end actions, page identity, retained focus and visible final characters.

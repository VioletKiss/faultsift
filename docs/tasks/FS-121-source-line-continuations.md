# FS-121: Identify physical lines that continue across source pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0003, 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Help the reader recognize a fragment of a log line at either end of a source page.

## Context

Source navigation preserves byte coordinates and aligns valid UTF-8. A page can start inside a stack frame or end part way through a message. A previous or next page alone does not establish whether the physical line continues. The bytes immediately before the two adjusted cuts supply this information without reading adjacent pages.

## In Scope

Share the Line Access scanner's terminator-end predicate with bounded desktop evidence reads. Return two booleans on existing source replies. Show a compact indication of the affected edge or edges in the current text and hex views and expose it to assistive technology. Cover the byte contract through to the displayed result.

## Out of Scope

Line numbering for arbitrary byte addresses, a new index, fetching neighbors, stitching fragments, changing sample or page bounds, event or encoding rules, new controls, dependencies, permissions and large-log benchmarks.

## Dependencies

ADR-0004 physical lines and ADR-0008 source pages. Build on the verified FS-120 reader, including FS-059 range feedback and absolute byte navigation.

## Technical Constraints

Use the existing seven-byte probes. Reserve four bytes before each nominal cut so even a three-byte shift leaves its predecessor available. The leading byte of a split scalar can be at most three bytes before the cut and its final byte at most two bytes after. Keep the same read count, maximum page length, snapshot validation, memory bounds, 200 ms sampling and scanner state machine. Reuse the Line Access rule in Rust. React only presents the booleans.

## Acceptance Criteria

- Both ordinary paging and absolute byte lookup report whether a physical line crosses each actual edge. Adjacent pages agree at a shared cut. A split between CR and LF counts as a continuation. A cut after LF or CRLF, file start and EOF never do. Lone CR remains content. Do not invent a continuation for an unterminated final line at EOF.
- Preserve existing UTF-8 alignment, raw bytes, previews, absolute offsets, highlights, sample and context counts, notices, selection and keyboard navigation. No extra reads or IPC for line information. Keep the scanner's cursor, index and cancellation behavior.
- Indicate either or both continuing edges in text and hex, separately from the original evidence. No hint on complete edges. Do not change copied bytes or text. Keep the hint available when the reader has keyboard focus without obscuring the byte marker or adding tab stops.
- Bind the indication to the current reply. Hide stale information during replacement of the page, failure and retry. Ignore late page results after a sample change.

## Test Cases

All byte values for the terminator predicate. LF, CRLF at and across a cut, lone CR, NUL, malformed UTF-8, valid multi-byte scalars with all split positions, BOF, EOF without newline, long lines spanning several pages, context pages, sample switches, stale or failed reads and absolute jumps. Include large coordinates in bounded tests.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs121-nav-1
git diff --check
```

Compare old and new Windows WebView2 builds at 660×520 and 1280×768 on small synthetic logs. Compare both edges to original file bytes, including a moved UTF-8 boundary and split CRLF. Exercise both modes and check byte fidelity, keyboard focus, layout and source requests. Require independent review followed by Windows, Ubuntu and frontend CI for the exact pushed commit.

## Local Evidence

All listed checks passed. The workspace ran 253 Rust tests plus eight child runs, 184 frontend tests, 37 driver tests and 102 Windows navigation checks. Three focused frontend cases failed on the old UI and passed after the change. A local comparison of the previous and new cut algorithms with Rust UTF-8 chunk boundaries verified 13,689,304 positions. This covered every Unicode scalar after LF and CR, plus arbitrary byte strings. The line indicators agreed with the byte preceding the adjusted cut.

On a 65,689-byte file the old and new WebView2 builds each exercised 46 states per window. Per size, 20 had no split, nine had only a leading split, nine only a trailing split and eight had both. The old reader lacked all 26 expected hints. The new reader matched all states in both sizes, including CR split from LF and an aligned cut three bytes before the nominal boundary immediately after LF. Each run used 11 ordinary page and 11 absolute byte requests. Original bytes, marked text, selection, keyboard focus, page descriptions and compact layout passed.

## Expected Files

Line Access scanner and public re-export, desktop document adapter and tests, frontend evidence types, reader, styles if needed, focused tests and this task.

## Risks

Inspecting nominal instead of adjusted edges, conflating visual wrapping with physical lines, moving the UTF-8 probe too far left, losing a predecessor near zero, duplicate newline rules and adding text to the evidence DOM.

## Open Questions

None.

## Review Focus

Bounded probe arithmetic, unchanged preview and byte navigation, exact CRLF and EOF behavior, scanner consistency, lifecycle and compact keyboard access.

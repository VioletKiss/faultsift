# FS-175: Distinguish CRLF split across source pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0003, 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Let a reader tell when a CR at the end of a page or LF at the start is half of a CRLF terminator without fetching another page.

## Context

FS-121 correctly labels CR followed by LF across a page boundary as a physical line continuation. A CR followed by ordinary content gives the same warning, despite that CR being content. The existing boundary probes already see both bytes.

## In Scope

Add startsWithSplitCrlf and endsWithSplitCrlf booleans on the existing evidence response. Annotate the corresponding continuation messages in the text and hex toolbar and in the reader's accessible description.

## Out of Scope

Changing source or sample bytes, aligning pages to newlines, changing line scanning, interpreting embedded CR in the renderer, extra controls, requests, dependencies, large scans and progress tuning.

## Dependencies

Verified FS-174 desktop, FS-121 physical continuation probes and ADR-0004 line semantics.

## Technical Constraints

Use the same seven-byte probes at the actual UTF-8-aligned cuts and the shared Line Access predicate in Rust. Preserve the existing continuation flags, byte-exact ranges, page mapping, memory bounds and request counts. Keep all explanatory text outside the evidence.

## Acceptance Criteria

- A cut between CR and LF is identified from either page with the correct first or last byte. A page can report both splits. Preserve the existing indication of a continued line.
- A standalone CR, an LF without preceding CR, a complete CRLF before or after a cut, an adjusted UTF-8 boundary, BOF and EOF never produce a false split.
- Ordinary paging and absolute byte location agree. Text and hex, visible and accessible descriptions agree without changing selection, original bytes or focus behavior. Notices follow the current page and cannot outlive it.

## Test Cases

Contrast CR followed by LF or content across the cut. Include both edges, a final CR, malformed bytes, valid multibyte scalars, jump to both bytes, page changes, both modes and a retired reply.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs175-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs175-recovery-1
git diff --check
```

Compare FS-174 and the new Windows build at 660 × 520 and 1280 × 768 on small synthetic evidence. Check both page edges against the bytes, layout, ranges, keyboard behavior and source requests. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 272 Rust tests, 367 frontend tests, 84 portable navigation tests, 157 Windows navigation checks matching FS-174 and recovery across four profiles. The new byte jump and frontend regression cases failed before their respective implementations and passed afterwards. No dependency changes.

Two isolated Windows WebView2 runs per build exercised a 49,159-byte Logback sample at 660 × 520 and 1280 × 768. Cuts at 8192 and 16384 separated CR from LF. Additional edges covered a lone CR, an LF after ordinary content, a four-byte UTF-8 scalar shifted by three bytes, a complete CRLF and an unterminated final CR. Each run compared 32 states across text, hex, paging, byte jumps and arrow keys. In each window 15 states had at least one split terminator and gained the corresponding visible and accessible detail. The other 17 retained their prior labels.

Page ranges, rendered and highlighted content hashes against the original slices, byte markers and focus checks passed. After loading the initial page each run issued six further page requests and ten byte requests. File hashes and exclusive reopen checks passed. Fixtures and probes stayed under target.

## Expected Files

Desktop document and Rust tests, evidence API, Investigation view, App tests and this contract.

## Risks

Checking a page in isolation could mislabel a lone CR. Moving a cut would change coordinates. A stale label could falsely describe a different sample.

## Open Questions

None.

## Review Focus

Adjusted boundaries, adjacency, consistent paging and byte location, no new I/O, accessible text and unmodified evidence.

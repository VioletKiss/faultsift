# FS-188: Show the selection shortcut in the text reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let someone reading original text discover how to inspect a selection in bytes without moving focus away from that text.

## Context

The existing Ctrl+Enter action in the pattern list opens the reader. In a focused text reader it locates a selection. FS-101 recorded that tabbing through the byte input can collapse the selection. The second shortcut is currently described by a hover title and an accessibility description.

## In Scope

Show the selection prerequisite, key chord and byte-range result in the existing byte controls for loaded text. Keep the current accessible instructions and mode button. Use the available space at wide widths and allow wrapping on compact screens.

## Out of Scope

New shortcuts or actions, selection tracking, changing keyboard dispatch, reading the clipboard, modifying the evidence, mapping or requests, global help, large-file runs, dependencies and permissions.

## Dependencies

Verified FS-187. Preserve FS-101 selection behavior, FS-109 byte ranges, FS-150 readout visibility and FS-159 through FS-161 mode transitions.

## Technical Constraints

Base the hint on the rendered mode only. Keep it outside the preformatted evidence and its native selection. No extra focus target, duplicate accessible announcement, event listener, measuring code or selection-driven render. Preserve existing hints for pointer and assistive technology users.

## Acceptance Criteria

- A visible text-mode cue explains selecting original text and using Ctrl+Enter to inspect its byte range. No need to hover, focus a control or make a selection to discover it.
- Hide it in hex, including ordinary unmarked hex, and while evidence is unavailable. Restore it for loaded text after switching back or changing pages. Preserve text, counts, line continuation information and error feedback.
- Selecting alone keeps the selection. Ctrl+Enter locates an exact range without a command on the current page. Preserve button activation, byte feedback, focus, return to text and existing Escape behavior.
- Keep the hint and mode control legible without obscuring the source or overflowing the document, including at compact sizes with invalid UTF-8 and direction notices.

## Test Cases

Text and hex with and without a marker, selection spanning inline fields, mode round trips, a delayed or failed read, paging, narrow and wide windows, multiple encoding notices and keyboard-only use.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs188-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs188-recovery-1
git diff --check
```

Check the Windows builds at compact, split and wide sizes with bounded synthetic input. Compare hint discovery, selection, exact locations, geometry and calls with FS-187. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 393 frontend tests and 94 portable tests. Four of the five focused test cases failed against FS-187 for missing guidance. All 170 Windows navigation checks matched the previous build, and eight recovery checks passed across four profiles.

A 10,102-byte Logback fixture had two malformed bytes and two direction controls on the first page. In both builds, a backward selection across orders.Billing and the Chinese message followed by Ctrl+Enter produced [37, 66), a 29-byte range starting with 0x6f. The local actions made no requests. Paging made one read for page 1. All six probe files retained their hashes and permitted exclusive locking after exit.

The updated text view showed the cue before selection, while selected, on return from both forms of hex and on the next page. Both hex views omitted it. With both notices present, wrapping the cue cost about 27 CSS pixels at 660 × 520 and 691 × 520. The source pane retained 207 and 204 pixels respectively. At 1280 × 768 the cue fit on the same line and the pane stayed at 330 pixels. The cue, mode control and source were simultaneously visible without horizontal overflow.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/ByteJump.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

A cue in hex can promise an unavailable shortcut. Reflow can obscure text or controls in a compact reader. Inserting a hint in the source would corrupt selection mapping.

## Open Questions

None.

## Review Focus

Actual text mode, accurate visible guidance, native focus and selection behavior, and compact layout.

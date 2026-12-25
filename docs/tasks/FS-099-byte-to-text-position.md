# FS-099: Keep a located byte in view when returning to text

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Read the text around a confirmed hexadecimal byte without manually finding it again after the view changes.

## Context

The location is cleared on return to text under FS-066. Hex and text have different line wrapping, and their content heights can differ in either direction. Keeping a pixel offset or a scroll percentage cannot identify the corresponding line. Resolve the position within the current rendered page at the moment of the switch.

## In Scope

One transition from a marked hex page to its original text, keyboard and pointer activation, automatic reveal of the corresponding text and focused regression coverage.

## Out of Scope

Persistent markers, navigation history, mapping unmarked scrolling, changing decoding or annotations, changing sample or paging behavior, new shortcuts, IPC changes and large-file runs.

## Dependencies

Continue FS-098. Preserve FS-066 and FS-079 clearing, FS-069 message and class ranges, FS-080 byte steps and FS-090/091 notice semantics.

## Technical Constraints

Use only the current page and the confirmed relative byte position. The adjusted page has at most 8,195 bytes. No new source request, file access, per-byte markup, persistent offset table, extra page retention, timer, dependency or permission. Preserve the exact decoded text and the existing DOM selection and annotation boundaries.

## Acceptance Criteria

- Switching from a confirmed byte to text brings the corresponding character or replacement character into view in the original reader. Respect the current page, selected pattern, sample, and minute. Use the confirmed marker even if the address field contains an unrelated draft.
- A byte inside a multibyte character leads to the same character as its first byte. Account for supplementary characters, malformed sequences, a literal replacement character, a BOM and mixed line endings. For a nonprinting character reveal its line where the renderer supplies a box.
- Clear the marker, address, value and step actions as before. Leave focus on the active mode control. A held Enter must not repeatedly flip modes.
- Do not apply an obsolete location to an unmarked toggle, navigation to another page or a new selection. No extra command or text insertion.

## Test Cases

Byte zero and final byte, offsets above the JavaScript safe integer range, text before and after the sample, nested message and exception spans, UTF-8 continuation bytes, malformed/truncated input, drafts, repeated switching, keyboard focus and ordinary page navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs099-nav-2
git diff --check
```

Compare the previous build and the updated Windows WebView2 build on a small synthetic log. Check the target line, unchanged decoded text, marker removal, focus and command counts at compact and wide sizes. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed, including 138 frontend tests, 23 portable driver tests and 59 desktop navigation checks.

In a 38,543-byte fixture with repeated stack frames, six offsets tested early, middle and late positions, a Chinese character, a supplementary character and a malformed sequence. Returning to text on the previous executable lost four positions at 660 × 520 and one at 1280 × 768. The final build passed all six keyboard cases at both sizes and at 691 × 650 and 960 × 768. Each run required one initial jump to the page and no additional command for the six switches.

Pointer tests placed the mode control at the bottom edge of the compact and wide windows. These revealed a second scroll boundary. At the final byte of a page with both encoding and direction notices, the compact window also needed the text pane to yield space to the controls. The final build passed all 18 pointer checks across these three cases and six more checks holding Enter through the mode change. The text and sample stayed exact and the control kept focus.

## Expected Files

Desktop reader, compact layout, focused tests and this record.

## Risks

Confusing UTF-16 indices with byte offsets, splitting a multibyte character or a malformed sequence, matching repeated text by content, using a draft, stale reveal or losing focus during a layout change.

## Open Questions

None.

## Review Focus

Correct byte-to-text mapping in the presence of malformed data, existing spans and surrogate pairs, one-shot behavior, bounded work, visibility and keyboard continuity.

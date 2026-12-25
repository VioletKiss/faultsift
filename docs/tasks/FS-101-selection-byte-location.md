# FS-101: Locate a text selection in the original bytes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Verify a selected part of the original log in the hex reader without manually calculating its absolute byte offset.

## Context

FS-099 brings a confirmed byte into view in text. The other direction needs an unambiguous target. The same string can occur many times and encoding the rendered text would substitute three bytes for each malformed sequence. Use the start of an explicit source selection, current page bytes and the adapter's existing invalid sequence starts.

## In Scope

Use the existing switch to hexadecimal when the source contains a nonempty selection. WebView2 collapses a selection when Tab passes through an input. Support Ctrl+Enter within the selected text so keyboard users can act before leaving it. Make this behavior discoverable. Reuse the current exact-byte readout, highlight and navigation. Test keyboard and pointer activation, repeated content, annotations and malformed input.

## Out of Scope

Global shortcuts, selection history, search, editable source, clipboard access, persistent or cross-page ranges, new commands, file scans or changing decoding, dependencies and permissions.

## Dependencies

Continue FS-100. Preserve FS-066 exact navigation, FS-079 byte values, FS-080 native selection, FS-090 invalid sequence navigation and FS-099 return to text.

## Technical Constraints

Resolve only an explicit action against the current text in its mounted reader. Do not search by content. Use the existing bounded page of at most 8,195 bytes and exact decimal file coordinates. Do not add per-byte elements, offset tables, retained source pages, timers or per-selection rerenders. Preserve native selection and copy. No additional reads or IPC.

## Acceptance Criteria

- On entering hex with one nonempty text selection wholly inside the reader, focus and reveal the first byte of the first selected character in document order. Preserve the existing sample and highlights, including message and exception spans. Keep byte value, membership, draft and adjacent steps consistent with this confirmed position.
- Distinguish repeated text, BOM, CRLF, BMP and supplementary characters, valid U+FFFD and malformed or truncated sequences. Preserve exact offsets beyond the JavaScript safe integer range.
- Empty, outside or cross-boundary selections retain the ordinary mode switch. Never reuse an earlier range. Selecting text or copying alone must not change mode, selection or requests. Switching to text still clears the byte marker.
- Ctrl+Enter acts only on a valid selection in the focused text reader. Ignore repeats, composition, other modifiers and shortcuts outside the reader. Keep the mode switch keyboard-accessible and preserve repeat protection. Do not change the current group, minute or sample.

## Test Cases

Forward and backward selections, byte zero, final byte, nested DOM spans, malformed bytes on both sides of a bitmap word boundary, multibyte scalars, selection from context into the sample, empty and outside ranges, edited drafts, repeated activation and a new page.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs101-nav-2
git diff --check
```

Exercise the packaged WebView2 app with a small synthetic log at compact and wide sizes. Check actual selection, keyboard and pointer input, exact markers and unchanged command counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Formatting, lint, type checking, 145 frontend tests, 23 portable driver tests, both builds, the 59-check Windows navigation run and diff checks passed.
- On FS-100, pointer activation retained the range until the click, but moving focus through the byte input collapsed it. In the first implementation, a range spanning annotations could survive the switch and prevent the next arrow step. The confirmed action now consumes that range before focusing the hex view.
- With a 38,543-byte synthetic fixture, a local WebView2 probe passed 11 checks at each of 660, 691, 960 and 1280 CSS pixels. Forward and backward drags via click and Ctrl+Enter found byte 440. A repeated occurrence near the page end mapped to 8,360. Malformed input and literal U+FFFD began at 195 and 203. Each of ten locations per width allowed stepping right and back without another source call. The collapsed selection used the ordinary switch.
- An independent mapping comparison covered 358,741 windows and 2,274,455 UTF-16 positions. The large-offset checks use synthetic metadata. No large-log scan was needed.

## Expected Files

Desktop evidence reader and presentation helpers, focused tests, this record.

## Risks

Stale browser ranges, selecting in reverse, splitting surrogate pairs, treating malformed sequences as literal replacements, or interfering with ordinary text selection.

## Open Questions

None.

## Review Focus

Explicit activation, current-page ownership, byte mapping, unchanged selection behavior before activation, bounded work and compact layout.

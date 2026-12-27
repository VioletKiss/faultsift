# FS-267: Wrap trailing source whitespace

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Show the end of a long run of spaces or tabs in original text, including after a byte return or an explicit message edge jump.

## Context

On Windows a Logback message ending in 300 spaces placed the final space at x 2753 with a right boundary of 1240 in a 1280-pixel window. The hanging spaces did not extend scrollWidth. Horizontal scroll adjustments therefore cannot reliably reveal them. Inserting glyphs or line breaks would change evidence or selection coordinates. Use the browser's preserved-space wrapping for text only.

## In Scope

Original text wrapping and focused desktop regression coverage for measured whitespace geometry, source fidelity, navigation and selection.

## Out of Scope

Changing the hex layout, raw text or line endings, previews, parser, byte mapping, navigation policy, file handling, dependencies, large-file measurements and releases.

## Dependencies

FS-099 byte returns, FS-153 edge tracking, the existing blank-line acceptance case and verified FS-266.

## Technical Constraints

Use the current bounded reader and existing geometry and focus handling. No extra spans, per-character work in application code, listeners, file reads or IPC. Preserve tab stops, annotation boundaries and 200 ms progress sampling.

## Acceptance Criteria

- Long runs of spaces, tabs or both wrap inside the text pane. The last whitespace box fits inside both viewports on return from its byte and on message end jumps, including narrowing and widening while the reader has focus.
- Preserve exact source, selection addresses, line endings, marker clearing, tab width, focus and unmodified hex output. Local actions issue no new calls.
- Make the Windows navigation driver detect horizontal clipping even when scrollWidth equals clientWidth. Keep the existing CRLF and selection checks.

## Test Cases

Spaces or tabs before CRLF, a mixed run before LF, a long tab run to EOF, a multibyte prefix, whitespace-only selections, active resizes, malformed input and the blank-line return.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs267-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs267-recovery-1
git diff --check
```

Compare WebView2 builds on small Logback files at 660, 691, 960 and 1280 pixels wide. Check measured character boxes, raw text, hex, keyboard focus, selection, command counts, input and executable hashes and exclusive file access. Compare the standard navigation checkpoints, accounting for the intentionally changed sixth fixture. Require independent review and exact-commit CI.

## Local Evidence

All listed commands passed on Windows. The focused text/hex test failed on FS-266. The new version passed all three focused tests, 652 frontend tests and 125 portable driver tests. The whitespace-only selection after a four-byte scalar mapped to [302, 304) and kept both the exact annotation and CRLF.

Used four isolated WebView2 runs per build with Logback messages starting with “begin” and a supplementary character, followed by 300 spaces or 90 tabs before CRLF, 64 repetitions of Tab / two spaces / Tab before LF, or 1,900 tabs to EOF. On each file, locate the final whitespace byte, return to text and activate message end at 960×680, 660×520, 691×520 and 1280×768. From 960 and 691 narrow to 660 and back with the reader focused. Measure the final character with a DOM Range after layout, then select the final five characters and locate their bytes. FS-266 clipped all 48 positions horizontally despite zero extra scroll width. All 48 fit on the candidate, including 16 returns, 16 jumps and 16 resizes. Text, mark, message, hex, tab size, selection start, cleared marker and focus matched expectations with no commands after the initial page.

The updated 7,204-byte navigation fixture retained the same blank CRLF. The driver rejected the previous executable after 169 checkpoints for a clipped space. The new executable passed all 207 checkpoints with the same records as FS-266 and all eight recovery checks. Confirmed executable and input hashes and exclusive access for eight focused inputs and 24 navigation inputs across the original, reproduction and final runs. No large-log measurements.

## Expected Files

Desktop reader, stylesheet and App tests. Desktop acceptance blank-line case, portable tests and README. This task.

## Risks

A tab near a wrap boundary could still extend past the reader. Whitespace can be clipped without increasing scrollable width. Changing hex wrapping could displace byte targets.

## Open Questions

None.

## Review Focus

Horizontal and vertical visibility, omitted or transformed whitespace, byte positions, no new reads and preservation of the blank-line and hex cases.

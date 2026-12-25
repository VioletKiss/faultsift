# FS-109: Inspect both byte boundaries of selected text

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Verify the exact length and final byte of selected source text in hex without manually counting bytes.

## Context

FS-101 locates the first selected byte. UTF-16 character counts and re-encoding displayed text cannot give reliable file lengths, especially for damaged UTF-8. Extend the existing page-local mapping to resolve both edges when the user explicitly acts on a selection. Retain two coordinates with the confirmed byte instead of tracking live browser selections.

## In Scope

Selection mapping, confirmed byte feedback, one action to alternate between the first and last selected bytes, and tests in the desktop reader.

## Out of Scope

Automatic selection listeners, modifying native copying, persistent ranges, highlighting every selected byte, cross-page selection, new shortcuts, commands, dependencies, parser and file changes.

## Dependencies

FS-066 file offsets, FS-080 adjacent steps, FS-090 invalid starts, FS-099 text return and FS-101 selection activation.

## Technical Constraints

Use the current bounded page, DOM range in document order and invalid sequence starts. Include every byte of every touched scalar or malformed sequence. Resolve in one pass on activation with constant extra mapping state. Store only the two exact endpoints, no page reference, text copy, per-byte nodes or offset table. Preserve decimal file coordinates, no extra IPC.

## Acceptance Criteria

- Click the existing hex switch or press Ctrl+Enter on a valid text selection to locate its first byte and report its original half-open file byte range and length. Handle backward selections, nested annotations, repeated content, CRLF, BOM, emoji and literal or malformed replacement characters, including coordinates above the safe integer range.
- When multiple bytes were selected, offer a keyboard-accessible end action, switching to a start action at the final byte. Keep one-byte selections compact. Reveal and focus the exact active byte with the usual value and sample membership. Keep the hex text and sample markup accurate.
- Retain the range while stepping or locating within it, editing a draft or visiting the pattern list and back. Leaving the range retires it, including when stepping right back. Clear it with the marker on a mode, page, sample or evidence change. Keep native copy and unselected switches unchanged.
- Preserve the focused first-byte action, working arrows, exact text reveal on return, and usable controls at compact sizes. No extra source requests.

## Test Cases

Both activation methods, reversed ranges, selection crossing a sample edge, surrogate halves, truncated sequences at EOF, malformed starts on adjacent bitmap words, a single byte, a whole page, draft and range exit, new sample, old page and repeated transitions.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs109-nav-1
git diff --check
```

Use small generated logs in Windows WebView2 to check exact addresses, focus, controls, marker visibility and cleanup at compact and wider sizes. Compare selected ranges to input bytes independently, including malformed sequences. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Three focused checks reproduced the missing selection range before implementation. Formatting, lint, type checking, 160 frontend tests, 29 portable driver tests, both builds, 73 packaged navigation checks and diff checks passed.
- A local differential check used Rust UTF-8 chunks and scalar widths to derive both byte bounds independently. With simulated DOM ranges and the actual TypeScript mapper, 3,453,110 selections across 323,147 inputs matched and 3,025 invalid selections returned no range. The comparison included malformed sequences, surrogate halves and large synthetic file offsets.
- Two Windows runs at 660 × 520 and 1280 × 768 used the same 38,543-byte fixture as the old build. Each size passed 102 steps over ten cases, including native drag selections, reversed annotations, an entire page, repeated frames, a single byte and a range crossing a sample edge. Both builds required only six explicit page changes. The new actions distinguished the malformed sequence at [195, 197) from a literal U+FFFD at [203, 206). Keyboard and pointer jumps revealed the correct bytes and returning to text cleared the range.

## Expected Files

Source selection mapping, investigation reader, byte controls and styles as needed, frontend tests and this task.

## Risks

Mistaking rendered lengths for source bytes, splitting a surrogate or replacement sequence, leaking an obsolete range, confusing the sample with the selection and adding excessive controls.

## Open Questions

None.

## Review Focus

Mapping and ownership, exact decimals, local work, interaction with drafts and navigation, visibility and feedback.

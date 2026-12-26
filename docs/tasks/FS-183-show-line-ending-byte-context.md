# FS-183: Show the role of a located CR or LF byte

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Explain whether a confirmed byte is line content, an LF terminator or one of the two bytes of a CRLF terminator.

## Context

The existing byte status identifies 0x0d and 0x0a individually. FS-175 explains a CRLF split in the page toolbar. A jump to a CR inside a page still gives the same byte description for a standalone CR and the start of a CRLF. ADR-0004 gives these cases different meanings.

## In Scope

Add concise context to the existing confirmed byte status. Preserve the byte description and exact hex marker. Check the real desktop blank-line navigation path and keep the UTF-8 description distinct.

## Out of Scope

Changing line scanning, deriving line numbers, interpreting an entire file's line endings, changing page cuts or evidence, reading another page, adding commands, controls, dependencies or release work.

## Dependencies

Verified FS-182, FS-112 byte detail, FS-175 exact page split flags and the existing desktop byte navigation checks.

## Technical Constraints

Use at most one immediate neighbor of the confirmed CR or LF inside the current evidence page. Use the corresponding split flag only when that neighbor lies outside the page. Never infer pairing from a continued line, a rendered glyph, a selection or a draft offset. Keep all file addresses exact and do not carry derived status between pages.

## Acceptance Criteria

- Distinguish the CR and LF of a CRLF terminator, including across a page cut. Identify standalone CR as content and standalone LF as a line ending. Keep decimal, hex, position and sample membership.
- Preserve original text, hex, selection, step navigation, focus, UTF-8 detail and page notices. Clear the explanation with its confirmed byte. Ignore unsubmitted and invalid edits.
- No new requests, scans or focus stops. Keep the readout visible at compact and wide sizes. The portable check must reject missing, incorrect and stale line context.

## Test Cases

Exercise consecutive CR and LF bytes, ordinary content, both edges of one page, continued lines without a split pair, a final CR, large offsets, draft changes, marker changes, selection or steps, and return to text. Verify exact agreement with file bytes in an isolated WebView2 run.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs183-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs183-recovery-2
git diff --check
```

Compare FS-182 and the updated Windows build on small synthetic inputs at 660 × 520 and 1280 × 768. Verify exact page and selection bytes, commands, marker and readout. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed with 389 frontend tests, 91 portable tests, 166 Windows navigation checks matching FS-182 and eight recovery checks across four profiles. The three changed driver files also passed node --check and Prettier. Five focused frontend cases failed before the change. The strengthened desktop driver rejected FS-182 at byte return LF after 142 matching checkpoints. Reopening and locking each navigation input twice succeeded.

The maximal page regression detected the new left-neighbor lookup at index 8193. It now asserts exact sets of raw indices separately for the initial moves and the final LF. Only the existing invalid marker, that LF and its preceding byte were accessed on the last jump. The page-edge cases also use exact offsets above 2^53.

For each build and window size, 45 states on the same 49,159-byte Logback input checked text, hex, keyboard selection, stepping, paging and absolute jumps. Include CR CR LF LF inside pages zero and one, split pairs at offsets 8192 and 16384, a lone CR at a cut, an LF after ordinary content, a four-byte UTF-8 scalar at a shifted boundary, a complete pair before a cut and an unterminated final CR. Each window gained 20 visible and accessible descriptions covering six CRLF starts, six CRLF ends, five isolated CR bytes and three isolated LF bytes. All other recorded state, including content hashes, focus checks, marker positions, selection ranges and the sequence of six page and ten byte requests after setup, matched the previous build. All four probe inputs retained their hashes and allowed exclusive locking.

## Expected Files

- apps/desktop/src/sourceSelection.ts
- apps/desktop/src/ByteJump.tsx
- apps/desktop/src/App.test.tsx
- docs/acceptance/desktop/preview.cjs
- docs/acceptance/desktop/breaks.cjs
- docs/acceptance/desktop/navigation.test.cjs
- This task spec

## Risks

Applying a split flag to an interior byte, a stale readout, losing precision, moving the marker or clipping the feedback when it wraps.

## Open Questions

None.

## Review Focus

Evidence adjacency, split-flag direction, exact status lifetime, visible and accessible feedback, bounded work and regression sensitivity.

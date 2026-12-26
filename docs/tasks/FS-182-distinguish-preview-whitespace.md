# FS-182: Distinguish collapsed whitespace in pattern previews

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Tell apart empty messages and distinct ASCII space and tab sequences in the pattern list before opening original evidence.

## Context

ADR-0006 preserves separators. The desktop can correctly report separate patterns while the webview collapses their logger or message previews to identical text. Space-only and tab-only messages can disappear. The old empty placeholder is also valid literal log content.

## In Scope

Annotate ambiguous horizontal whitespace in the bounded first-sample logger and message previews. Keep the notation consistent in the reader heading and message preview. Make the empty message state distinguishable from the literal placeholder. Check exact evidence and existing navigation.

## Out of Scope

Changing the parser, pattern identity, raw text, file names, byte coordinates, source selection, preview caps or requests. Other control characters, full-file whitespace detection, new commands, dependencies and release work.

## Dependencies

ADR-0006 and ADR-0008. Preserve FS-069 first-message evidence, FS-085 direction labels, FS-104 logger ranges and FS-139 through FS-142 preview origins and invalid byte actions. Continue from FS-181.

## Technical Constraints

Only inspect already returned previews on the current page and selected group. Keep single interior ASCII spaces in ordinary text. Distinguish actual runs from marker-like literal text. No inference about omitted bytes or original offsets from transformed text. Keep the raw source and all navigation targets unchanged.

## Acceptance Criteria

- Distinguish an empty message, the literal placeholder, a single space, several spaces, a tab and mixed runs in visible and accessible row text. Identify leading and trailing spaces. Retain run order and counts.
- Cover the logger independently from the message, including both fields in one pattern. Keep ordinary multilingual content, single interior spaces, filenames, valid literal labels, truncation, direction and encoding cues intact.
- Use the same first-sample annotations when scoped to another minute or viewing a last sample. Keep exact original bytes, spans and jumps. No extra focus stops, horizontal document overflow or IPC.

## Test Cases

Use global and scoped results with empty and literal messages, ambiguous separators, repeated groups, both fields, multibyte text, truncated prefixes, direction controls and invalid bytes. Verify original first-sample highlights and byte ranges.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs182-nav-3
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs182-recovery-3
git diff --check
```

Compare the FS-181 and updated builds on a small Logback fixture at 660 × 520 and 691 × 520. Check rendered and accessible names, selected rows, preview and original text, exact bytes, keyboard navigation and request counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 387 frontend tests and 91 portable tests. The original build failed focused cases for the empty placeholder, mixed space and tab runs and logger spacing. Additional tests cover a single space before an adapter-added ellipsis and literal marker text. An annotated field doubles an original opening bracket to distinguish it from an inserted label. Original evidence remains unchanged.

Review found collisions with literal direction warnings, spaces next to direction codes and literal badge text followed by an actual direction control. Both field tests reproduced the failures before correction. Preserve a single space on either side of each direction code as an explicit marker. Identify literal warning prefixes even in the first fragment before a direction code. Three additional WebView2 inputs at 691 × 520 gave 18 distinct rendered texts and accessible names for 18 literal and mixed runs, and 14 of each per field for 14 cases with direction controls or warning text. All three files kept their hashes and could be exclusively locked after exit.

The 3,238-byte Logback input repeats 20 patterns at 00:03 and 00:17. Compare an empty message, a literal （空消息）, one and two spaces, one tab, disk and full separated by different runs, leading and trailing spaces, literal bracketed labels, varied logger spacing, a direction control and a prefix with 192 alternating spaces and tabs. At 660 × 520 and 691 × 520 both global and minute lists on FS-181 had only 12 distinct rendered row texts and accessible names. Both updated lists had 20 of each. The expanded preview preserved all run labels when a row was clipped.

In each size, 30 keyboard selections in each build matched the first-sample bytes and logger and message spans. Switching to the last sample preserved its hex bytes. The command sequence after setup was identical at 76 calls per window, with no horizontal document overflow. All four probe files retained their hashes and allowed exclusive locking after exit. All 166 Windows navigation checkpoints matched FS-181, and eight recovery checks passed across four formats.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Treating a character count as a file offset, changing literal evidence, expanding long alternating runs excessively, missing a logger collision or breaking direction annotations.

## Open Questions

None.

## Review Focus

Distinguish display annotations from original bytes, including literal markers, truncation and accessible names. Check row and reader geometry, focus and request boundaries.

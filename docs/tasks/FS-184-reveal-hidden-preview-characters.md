# FS-184: Reveal hidden characters in pattern previews

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Make visually identical pattern previews distinguishable when the logger or message contains a zero-width space, soft hyphen or other specified nonprinting character.

## Context

A Logback sample can contain separate groups for disk full and versions with U+200B, U+2060, U+FEFF or U+00AD inside the first word. The list and first-sample heading can paint them identically. Other controls can render as the same missing glyph. ADR-0006 preserves these bytes in otherwise ordinary messages.

## In Scope

In bounded pattern previews, use an early field badge and bracketed uppercase code points for U+00AD, U+200B, U+2060, U+FEFF and Unicode Cc controls other than Tab. Show the same annotations in the first-sample reader heading and message preview. Combine with existing space and Tab labels and preserve distinct direction warnings.

## Out of Scope

Blanket filtering of Unicode format characters, altering emoji joins or script shaping, inspecting omitted text, changing filenames, grouping, decoding, raw evidence, positions or transport. No new jumps, dependencies, scans or release work.

## Dependencies

Verified FS-183, FS-085 direction control display, FS-182 whitespace handling and ADR-0008 bounded presentation.

## Technical Constraints

Use only existing preview values. Keep every selected character in order and preserve the code point even for repeated values. Retain literal text, doubling the literal opening bracket in marked fields. Use one badge for a field mixing new labels with whitespace labels. Do not map positions from transformed strings to raw byte offsets.

## Acceptance Criteria

- Distinguish the specified characters from unmarked text and literal markers in visible and accessible logger and message previews. Preserve actual values and order, ordinary spaces, multilingual text, joiners and emoji.
- Keep direction, whitespace, invalid-byte and truncation cues distinct. Never replace a literal label with a code point or flag a control outside the available preview.
- Match previews in global and minute rows, heading and expanded message. Preserve raw highlights, selection, hex and original-byte navigation. No new IPC or focus targets and no document overflow in a compact window.

## Test Cases

Check controls at edges, adjacent controls, mixed whitespace, literal labels and brackets, direction controls, both fields, capped prefixes, repeated groups and a different last sample. Include ordinary Arabic or Hebrew, joined emoji and both valid and malformed input.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs184-nav-3
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs184-recovery-3
git diff --check
```

Compare the previous and updated Windows builds on a small synthetic Logback file in compact and split layouts. Check visible rows, accessible names, keyboard selection, source text, byte values and calls. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 390 frontend and 91 portable tests. Five focused tests failed on FS-183 and passed with the new preview notation. The Windows driver preserved the 166 navigation checkpoints and eight recovery checks across four profiles.

A 3,064-byte Logback fixture repeated 20 groups at 00:03 and 00:17. The first five messages used disk full with no extra character or one of U+200B, U+FEFF, U+00AD and U+2060 inserted after di. Before this change each painted at the same 39.39 CSS pixels in the global and scoped lists. The updated builds showed four explicit code points and one plain message, including in the accessible names. The first ten messages, also covering NUL, ESC, DEL, U+0085 and CR, fit without clipping at 660 × 520 and 691 × 520. Longer rows can still clip. The expanded preview preserved all 96 soft hyphens at the 192-byte cap and the truncation indicator.

Forty keyboard selections per window matched the original first-sample text and highlighted fields. A last-sample check matched the exact hex and first-sample annotations. The 101 calls per window after setup matched FS-183 in order. A second fixture mixed hidden characters with direction controls and an invalid byte. The corresponding jumps landed at bytes 50, 75 and 84 with exact hex, visible markers and focus, without further requests. All six probe inputs retained their hashes and permitted exclusive locking after exit.

Review exposed collisions where literal text spanning the two fields could imitate a message badge, including when both messages had a real hidden character. The accessible row name now states the number of actual special characters in each affected preview after the occurrence count. Ten cases on an additional 1,290-byte fixture produced ten distinct names in both global and minute results. These included literal marker text in either field, a message containing the suffix itself, and different numbers of controls in both fields. The minute assertions also preserved the first-sample origin.

## Expected Files

- apps/desktop/src/App.css
- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

A literal label could look like a real code point. Blanket matching can damage valid writing systems. Expanding repeated controls can clip a row or overflow a window. An annotation could displace an evidence target.

## Open Questions

None.

## Review Focus

Exact scope of characters, escaping and composition with FS-182, raw evidence, navigation, clipping and bounded work.

# FS-068: Reject multiline edits across investigation navigation fields

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0008

## Goal

Prevent navigating to an unintended minute, page or sample segment when the desktop normalizes an edit before validation.

## Context

FS-066 found that a single-line input could drop a trailing line break before validation. A date and time separated by a newline can also become a valid minute. The same browser behavior affects other navigation fields. Validating the resulting string alone cannot recover the original edit. Reuse the byte field's input guard and keep each field's own validation rules.

## In Scope

One local input guard for timeline and pattern page numbers, sample segments, file byte offsets and the minute locator. Keep inline accessible feedback and cancel the effect of superseded minute lookups.

## Out of Scope

New navigation modes, changing valid formats, global input or clipboard listeners, clipboard access outside user paste, native permissions, new dependencies or Rust changes.

## Dependencies

Continue verified FS-067. Preserve the existing navigation contracts and quick Windows check.

## Technical Constraints

Inspect insertions before native single-line cleanup. Never retain rejected text. No IPC, reads or page changes for invalid edits. Keep handlers local to mounted fields and remove them on unmount.

## Acceptance Criteria

- Reject embedded and trailing LF, CR and CRLF on paste and beforeinput. Clear the draft and show the field's accessible validation error. Enter cannot send the old value.
- Keep selection, scope and evidence. A rejected edit retires pending minute requests and stale options. A late reply cannot navigate, steal focus or invalidate the session.
- Escape restores the current position or empty field as appropriate. Valid input, normal Enter, focus, retries and page changes continue to work. No shortcuts outside the field.

## Test Cases

Trailing and embedded line breaks, previously valid drafts, pending minute lookups, actual page/segment changes and remounts, valid pastes, byte and context state.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Exercise Windows WebView insertion and simulated paste with a small fixture. Compare pre-fix behavior to the fixed build, preserving evidence across invalid edits and allowing valid jumps. Repeat the tracked desktop navigation check. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

On a 24,897-byte fixture with 23 patterns and 23 minutes, the FS-067 build converted 2 followed by LF to a page or segment number. Enter then navigated away. Replacing the space in a minute with LF also navigated to 00:22. The byte field already rejected these edits. The corrected Windows release passed 18 focused checks at 660 × 520 across the five fields, including simulated CRLF paste, Escape, scroll retention and subsequent valid input. It also passed 25 standard navigation, 42 byte and 49 keyboard checks.

## Expected Files

Navigation input guard, affected desktop fields, frontend tests and task spec.

## Risks

Browser text normalization before change events, stale callbacks after remount, validation interrupted by a late result, accidental rejection of ordinary Enter.

## Open Questions

None.

## Review Focus

Original edit validation, lifecycle cleanup, request retirement, focus and unchanged desktop semantics.

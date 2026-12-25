# FS-082: Require deliberate read retries after holding Enter

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Give an investigator time to read a failure and decide whether to retry even if a key is still held.

## Context

FS-075 and FS-076 restore focus to Retry after unsuccessful reads. A browser may deliver repeated Enter keydowns to that button before the original keyup. A pending request guard alone cannot reject a second activation after completion. The minute locator also returns focus to its input, where holding Enter can submit the same completed lookup again.

## In Scope

Guard native Enter activation on read retry buttons and the minute lookup form. Test a held key across focus changes, successful recovery and ordinary navigation.

## Out of Scope

Changing normal consecutive paging, retry policy, timing of queries, global key handlers, backoff, input validation, the native picker, permissions, new dependencies or backend work.

## Dependencies

Use verified FS-081. Preserve FS-044 manual recovery, FS-062 minute lookup, FS-075 source retry, FS-076 list paging and FS-077 keyboard scope navigation.

## Technical Constraints

Handle only repeating Enter locally. Leave composition, ordinary keydown, click and Space handling to their current controls. No timers, new state or new requests. Keep the current focus targets, session and request identity.

## Acceptance Criteria

- Enter auto-repeat on any read retry button must not activate the button or read again. A new press after release or an ordinary click can retry exactly the failed request. Repeated temporary failures remain recoverable.
- Prevent Enter auto-repeat from submitting a minute lookup or choosing an option. Keep the feedback after a failed or missing lookup stable. Preserve Escape, focus, pending guards and scope changes.
- Keep normal pager activation, source evidence, active filter, intentional retries and keyboard input intact. Avoid handling unrelated keystrokes outside these controls.

## Test Cases

Repeat on focused timeline, pattern and source retry buttons, retries after failures, repeated minute submission after a gap or temporary error, an explicit retry, ordinary typing, Escape, composition and unrelated controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs082-nav-1
git diff --check
```

Reproduce native key repeat in the previous Windows build using an isolated small synthetic log. Temporarily lock part of that fixture, exercise retry, unlock it and confirm exact recovery without changing the data. Repeat with the new build at 660 × 520 and 691 × 650. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The FS-081 executable reproduced both failures at both sizes. An initial Enter and one repeat before keyup produced two retry clicks and two source loads. The same input at a missing minute submitted twice. With the fix each action produced one load, and a fresh press worked. Unlocking the 28,403-byte fixture restored the exact byte 20,591 (0x20) in the last sample. Both windows passed all seven checks. All 94 frontend tests, 13 driver tests and 33 standard Windows navigation checks passed.

## Expected Files

Desktop read feedback, minute locator, local keyboard handling, frontend tests and this task.

## Risks

A synthetic key event alone may not exercise native activation. A global or time-based guard could suppress legitimate retries or interrupt paging.

## Open Questions

None.

## Review Focus

Real browser defaults, scope of the guard, manual recovery and existing navigation behavior.

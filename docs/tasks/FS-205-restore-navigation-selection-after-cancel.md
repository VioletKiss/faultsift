# FS-205: Keep the navigation edit selection after cancelling Ctrl+O

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Resume editing a draft at the same caret or selection when the user cancels choosing or scanning a replacement log.

## Context

Navigation fields select all on focus so a user can replace the current value quickly. FS-074 returns keyboard focus on cancellation. Moving from a text field to Cancel and back can turn a one-character correction into an overwrite of the whole draft. A user editing the middle digit of 307 should still be able to type 5 to produce 357 after cancellation.

## In Scope

Keep the live selection endpoints and direction for a retained text input when the app returns focus after cancellation. Exercise the native picker and a controlled worker, the text navigation fields and ordinary focus behavior.

## Out of Scope

Changes to draft validation, text selection in the evidence view, general focus order, picker or host behavior, polling, release work or performance measurements.

## Dependencies

Verified FS-204 and existing FS-074 cancellation focus, FS-095 repeat protection and navigation edit behavior.

## Technical Constraints

Use the same retained control and its current edit state. Never restore draft text, copy stale input values or apply an old range to a replacement node. No timers, extra commands, global listeners or new dependencies. Keep the current file-action guards and 200 ms sampling interval.

## Acceptance Criteria

- Ctrl+O followed by dismissal or cancellation returns to the original text control with the current caret or selection, including backward selections. A subsequent edit changes only the intended range. Ordinary entry into the field still selects all.
- Keep edits made while registration is pending. Prefer a more recent selection if the user revisits the field. Respect deliberately moved focus and the existing fallback for an unavailable origin.
- Leave non-text inputs, held Enter suppression, cancellation retry, failed opens and successful replacements intact. Never submit the restored draft or re-read the source during focus restoration.

## Test Cases

Byte offset, minute and paging drafts. Mid-string caret, one-character selection, direction, newer edit, explicit focus movement, ordinary re-entry, non-text origin and detached control. Exercise both picker dismissal and worker cancellation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs205-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs205-recovery-1
git diff --check
```

Compare the previous Windows build with the candidate in a compact native WebView. Use a real file picker for dismissal and controlled bridge replies for worker cancellation. Inspect the selection, resulting text, focus and retained evidence. Compare the navigation records, file hashes and exclusive locks after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 457 frontend tests, 95 portable driver tests, the release build, 176 Windows navigation checkpoints identical to FS-204 and eight recovery checks across four profiles.

Each 660 × 520 WebView opened the same 38,543-byte fixture at byte 5403. In all six baseline runs, typing 5 after cancelling replaced the entire draft. In the candidate, dismissing a real native picker and cancelling a controlled worker both preserved the backward selection of the middle digit of 307 and produced 357. A collapsed caret produced 3057. Moving the selection to the first digit while the worker was pending produced 507. A minute edit changed 10:15 to 10:55 and a segment edit changed 02 to 52.

Each candidate preserved the current selection direction, focus, visible field and marked evidence. Repeated Enter after worker cancellation did not submit the draft. Ordinary re-entry selected all. No extra evidence reads were observed. All twelve probe inputs retained their hashes and allowed exclusive locks after exit.

## Expected Files

Desktop App shell, frontend regression tests and this contract.

## Risks

Restoring stale positions, changing the user's new selection, suppressing ordinary select-all, raising a selection error on a checkbox, or submitting after held Enter.

## Open Questions

None.

## Review Focus

Lifetime of the current edit, focus ownership and identity, real keyboard editing and no interference with unrelated focus transitions.

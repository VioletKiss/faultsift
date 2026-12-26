# FS-225: Keep active navigation edits on replacement failure

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let the user finish editing a position in the current log when opening another log fails in the background.

## Context

The current investigation remains usable while a replacement builds. Its user can move from Cancel back to a navigation field. Unconditional focus on 关闭提示 then redirects the next key, including Enter. Returning focus to the original control would also select its entire value. Simply leaving focus alone could hide the error above the viewport. Keep the current edit and show the file alert together.

## In Scope

An ordinary rejected replacement after registration while an editable navigation field has focus in the live investigation. Keep the existing default failure action in other situations.

## Out of Scope

New shortcuts, changing the picker, paths, error strings, confirmation and cancellation semantics, data reads, timers, permissions or release work.

## Dependencies

Verified FS-224. Preserve FS-074 file focus, FS-116 explicit return, FS-171 confirmation pause, FS-198 capacity notices and FS-205 edit selection on cancellation.

## Technical Constraints

Decide at the error transition using the live field. Do not refocus or save and replay a draft, hold obsolete controls, or move focus on ordinary rerenders. Retain one accessible error and both actions when the reader exists. Preserve 200 ms polling and request guards.

## Acceptance Criteria

- After focus moves back from a pending replacement to a navigation text field, a normal open failure leaves the same field, text, selection direction and range intact. The next edit applies at the live range. No automatic submit, retry or read.
- At compact and wide Windows sizes show the failure reason, available actions and active field together. Keep the previous reader, highlighted byte and sample. Pointer dismissal returns to Open. Explicit return goes to the retained reader heading.
- A normal failure with focus still on Cancel or outside an editable field continues to focus dismissal. Preserve landing errors, cancellation, expiry, close, successful publication and unconfirmed publication handling.

## Test Cases

Deferred failure with byte, minute and page edits, a non-editor or an abandoned draft, visible failure and continued native editing, dismissal and reader return. Run the existing lifecycle and navigation suites.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs225-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs225-recovery-1
git diff --check
```

Compare the previous and candidate Windows builds using the native picker, an existing marked byte and a second synthetic log that exceeds the pattern budget. Delay delivery of the real rejection to edit the first log. Check keyboard selection, visible controls, action targets, calls, hashes and post-exit locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed with 503 frontend and 107 portable navigation tests. Three new edit cases failed against FS-224, while leaving the edit before rejection correctly focused dismissal on both builds. The Windows candidate with SHA-256 `EF38396362F5D54F175ED11D1B4C28034577F51377F3AA6897D5AE39C9C44EB4` preserved all 193 navigation observations and seven input digests and passed eight recovery checks across four profiles.

In Windows WebView2 at 660 × 520 and 1280 × 768, open the 38,543-byte navigation fixture, select a pattern, mark byte 5403 and press Ctrl+O. Choose the 1,900,660-byte recovery fixture with 16,385 patterns. Hold the actual capacity rejection at the bridge. Move from Cancel to the field, edit and select a digit backwards, then release the rejection.

In all six baseline runs focus moved to 关闭提示 and Enter dismissed the error. Four fields moved offscreen. In all six candidate runs the same field and selection remained active alongside the failure and both buttons. A 5 keypress changed 307 to 357, 10:15 to 10:55 or 02 to 52. Pointer activation returned to Open or the reader heading as requested. The reader, scroll position, selected pattern and byte marker survived, with no extra read. All 24 input digests and post-exit exclusive locks checked out. These small fixtures do not measure large-file performance.

## Expected Files

- apps/desktop/src/App.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

A hidden failure, lost caret or selection, a button moving during pointer activation, retaining focus after expiry or repeated focus transfers.

## Open Questions

None.

## Review Focus

Error identity, focus and scroll ownership, edit and reader lifetime, accessible feedback and the ordinary retry path.

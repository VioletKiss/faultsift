# FS-116: Return to retained evidence after a failed replacement

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let a keyboard user resume the current original-source investigation directly from a failed file switch.

## Context

A failed replacement preserves the previous investigation. The alert has the same title as an initial open failure and its dismissal leads to the file picker control. Overloading dismissal with an automatic return to a captured origin would lose the established retry path and could restore an obsolete selection. Offer a separate explicit route to the current reader heading.

## In Scope

Clarify switch failure in the file alert. Add a secondary keyboard and pointer action only for an existing reader. Verify the normal dismissal and the current selection through pending reads, failure and recovery.

## Out of Scope

Opening files automatically, new shortcuts or permissions, analysis, changes to progress or IPC, filenames in errors, history, backend changes, benchmark runs and dependencies.

## Dependencies

FS-044 and FS-074 file errors and focus, FS-095 repeat handling, FS-097 filename lifetime, FS-103 terminal sessions and FS-114 reader actions.

## Technical Constraints

Use the live investigation and its existing focus target. No retained DOM origin beyond the operation, timers, new read or revalidation, extra file state, stale name or path. Keep 200 ms sampling and success and cancellation behavior.

## Acceptance Criteria

- Distinguish a failed replacement from initial open and close errors. Do not imply the previous file is fresh. Keep the safe error message, visible focus on 关闭提示 and the existing dismissal target. Remove pending progress and name.
- With an existing reader, one Tab from 关闭提示 reaches 返回原文. Activation dismisses the file error and reveals the current 原文上下文 heading with focus. Preserve sample, scope, mode, scroll, marker, offset draft and reader identity. No file or page command, automatic retry or repeat activation.
- Offer the route only while that investigation has a reader. Respect current selection changes, loading and temporary errors. Never route into an empty, unselected, retired or replaced investigation. Keep terminal recovery, fresh retry and normal close available.
- Check keyboard and pointer behavior in compact and wide desktop windows. No clipped actions, offscreen heading on return or unexpected focus changes on unrelated responses.

## Test Cases

Registration failure, capacity error, named replacement, cancellation, initial and close failures, selection changes, late reads, failed source retry, concurrent expiry, empty file, replaced document and ordinary dismissal.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs116-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs116-recovery-1
git diff --check
```

Compare the previous and new release builds in Windows WebView2 with synthetic local files. Use the native picker for a capacity error, then verify keyboard return, visible heading, retained selection and absence of extra commands. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Six focused cases failed on FS-115 and passed on this change. Formatting, lint, type checks, 173 frontend tests, 34 driver tests, both builds and the diff check passed. The same Windows executable passed 95 navigation checks, eight recovery checks and four format fixtures.
- At 660×520 and 1280×768, open a 19,944-byte synthetic log, select the last sample for its minute, locate the eight-byte range [14540, 14548) in hex and edit the offset draft to 123. Use Ctrl+O to select a 1,900,660-byte fixture with 16,385 distinct patterns through the native picker. FS-115 offered only dismissal to Open.
- All eight checks per size passed on the new executable. One Tab and Enter or a pointer click returned to the visible source heading. Ordinary dismissal still focused Open. All six paths kept the same reader, selection, exact page content, marker and draft. Internal scroll stayed at 3,844 and 1,872 pixels respectively. No additional command followed any of the actions. Concurrent expiry and delayed reads were tested with deferred responses.

## Expected Files

Desktop app shell, investigation, frontend tests, styles if needed and this task.

## Risks

Reviving an obsolete selection, moving focus before the alert is removed, trapping the user away from the open button or confusing two failures in the same window.

## Open Questions

None.

## Review Focus

Focus order and ownership, reader lifetime, terminal invalidation, native action behavior, live command counts and label clarity.

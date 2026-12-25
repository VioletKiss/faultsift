# FS-103: Keep keyboard orientation when an investigation expires

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Guide a keyboard user from retired results to the existing recovery message and file selection action when the log has changed or the desktop session has expired.

## Context

A current read can retire the entire investigation, removing the focused result, reader or pager. A live alert announces the failure but does not place keyboard focus. Focusing an action immediately risks opening a picker. Reuse the existing non-tabbable recovery heading, keeping Tab available for explicit recovery.

## In Scope

One focus transfer on terminal invalidation when the old view loses focus. Check normal investigation, a retained toolbar, replacement, recovery and obsolete replies. Reproduce the file mutation on Windows.

## Out of Scope

New file operations, commands, automatic retry or reopen, filesystem watchers, timers, new shortcuts, layout changes, large scans, new dependencies or changes to the released acceptance scripts.

## Dependencies

FS-044 terminal read errors, FS-074 file focus, FS-075 source retry, FS-095 repeat handling and the standard FS-102 navigation run.

## Technical Constraints

Keep the investigation keyed by session. Preserve authoritative read identity checks. Do not add file reads, retain detached elements or compete with ongoing file actions. Keep the 200 ms progress interval and the normal Tab order.

## Acceptance Criteria

- For a current changed file or expired session, clear all evidence. If an idle investigation loses focus on removal, focus and reveal the matching recovery heading once. Keep its tab index at -1. Tab must reach the enabled recovery button.
- A still-focused toolbar action, pending replacement and its cancellation or failure retain their existing keyboard behavior. No focus change from retired reads or a rerender after a user has moved elsewhere.
- The failure never starts another read or opens the picker by itself. Explicit recovery can load a fresh document with its own title and evidence. Keep empty, transient retry and close behavior intact.

## Test Cases

Initial result failure, failed source paging from the keyboard, delayed failure with focus in the toolbar, cancellation during invalidation, stale responses after replacing a session and successful explicit recovery.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs103-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs103-recovery-2
git diff --check
```

Use isolated small writable fixtures with the native picker on compact and wide Windows WebView2. Compare the old and new focus after an actual append and the next Tab. Check the new title after choosing a fresh file. Use deferred requests for races. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- All 150 frontend tests, 26 portable driver tests, formatting, lint, type checks, builds and diff checks passed. Ten focused cases passed in three further consecutive runs.
- Three focus assertions failed on the original implementation. Independent review also caught an initial fix taking focus from Open when dismissal and a failed read committed together. The regression test waits for the failed page request and resolves dismissal in the same batch, verifying that focus goes straight to Open. The recovery check now runs after file actions restore focus.
- At 660 × 520 and 1280 × 768, an open writer appended six bytes to an 8,519-byte synthetic log, flushed and closed. Enter on Next triggered a current read. Both builds removed the old evidence. On FS-102 the active element became the document body with no visible focus. On the new build the alert heading received a visible focus ring at both sizes.
- In both versions one Tab reached the recovery button. Enter opened the system picker and the 121-byte replacement showed its own filename and exact new evidence. The new executable also passed 67 navigation checks, eight recovery checks and four format fixtures. The registration and late-response races used deferred test replies.

## Expected Files

Desktop investigation view, frontend tests and this task.

## Risks

Taking focus from a still-usable control, leaving stale evidence on screen, a held key reaching a file action or a late rejection moving focus in another document.

## Open Questions

None.

## Review Focus

Focus ownership, one-time handoff, session identity, compact viewport, native keyboard flow and request counts.

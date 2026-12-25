# FS-095: Require a fresh activation across desktop file actions

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent Enter auto-repeat during opening, cancellation, closing or error dismissal from activating a different action when keyboard focus moves.

## Context

FS-074 deliberately reveals Cancel and restores the original control after a cancelled replacement. A held key can outlive a command, including a failed cancel. A busy flag stops simultaneous operations but cannot protect a newly enabled control. After Ctrl+O, the restored target can even be Close or a pager. Disabling Enter repeats on every button would break ordinary navigation.

## In Scope

Guard the existing lifecycle actions, the file error dismissal and the immediate return to a shortcut origin after cancellation. Verify ordinary fresh activation, native buttons, form submissions, progress behavior and retained session state.

## Out of Scope

New key bindings, picker changes, timing or retry policy changes, progress changes, desktop permissions, backend changes, new dependencies, large logs and global repeat suppression.

## Dependencies

Continue FS-094. Preserve FS-042 progress and authoritative publication, FS-044 errors, FS-074 focus, FS-076 paging and FS-082 explicit retries.

## Technical Constraints

Use local React events and the existing Enter repeat check. No new window listeners, timers, extra requests, retained investigation elements after an operation, or release delays. Preserve ordinary input, Space, composition and pointer handling.

## Acceptance Criteria

- Repeated Enter must not begin an open, press Cancel, retry cancellation, dismiss an error, close the retained session or start a replacement from recovery. A fresh press or click remains usable.
- Returning focus after cancellation must not allow a held Enter to activate an arbitrary originating button or implicitly submit its form. Keep the prior evidence and scope. A fresh press and ordinary repeated paging still work. A user who already moved focus keeps control.
- Preserve busy guards, sample polling at 200 ms, keyboard-visible focus, stopping feedback, worker-wins races, error handling and obsolete response isolation. Never cancel automatically.

## Test Cases

Landing, toolbar, empty or invalid file recovery, failed and successful cancellation, close, error dismissal, Ctrl+O from a close button, reader, form or pager, fresh keydown, repeat, composition, Tab and pointer use.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs095-nav-1
git diff --check
```

Exercise real Enter repeats in isolated Windows WebView2 documents at 660 × 520 and 691 × 650. Gate file commands only inside the test document to deliver deterministic cancellation and errors. Compare activation counts against the baseline. Verify ordinary picker and keyboard behavior separately. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

All 133 frontend tests, 18 driver tests and 50 standard Windows checks passed. At each size on FS-094, ten repeated keydowns caused ten unintended clicks across file actions, including a close after cancelling a replacement started with Ctrl+O from Close. The updated build blocked all ten repeats and accepted fresh Enter presses in each 21-check run. File commands in this comparison used test replies.

A second comparison opened the standard synthetic fixture with the native picker. With replacement commands gated, cancelling from the file offset input or source pager previously submitted offset 8,399 or advanced a page. The corrected build blocked both repeated events per origin, then allowed fresh activation and ordinary repeated paging. Four focus checks passed at each size. The final probe observed default prevention during bubbling, after the application handled the key. Separately, 14 live picker checks per size preserved the original 277-pixel scroll position and selected sample on dismissal.

## Expected Files

Desktop shell, progress and recovery controls, frontend tests and this task.

## Risks

Unintended close or reopen, swallowing deliberate paging after returning focus, handling unrelated input or retaining obsolete elements.

## Open Questions

None.

## Review Focus

Actual repeated key dispatch, focus ownership, independent recovery after failure, preserved keyboard navigation and operation boundaries.

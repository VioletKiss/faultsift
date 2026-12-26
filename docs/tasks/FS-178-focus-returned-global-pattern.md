# FS-178: Restore focus to the pattern after returning to the whole file

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Continue keyboard investigation on the same pattern after 回到全文件, including across recoverable page failures.

## Context

FS-050 locates the global page while keeping the evidence. The heading stays focused after success and the first Tab can now reach a different highest-frequency pattern (FS-176). A delayed retry can also mistake a new return to the heading (FS-065) for permission to move focus.

## In Scope

- Keep the heading as a temporary focus target while the requested global page loads. Reveal and focus the retained row on success or the retry control on temporary failure.
- Cancel pending pattern entry focus on departure, even when the reader later returns to the same heading before the response arrives. Respect explicit retries.

## Out of Scope

New shortcuts, automatic retries, new data reads, other page navigation semantics, backend or release changes.

## Dependencies

FS-050, FS-065, FS-089, FS-176 and FS-177. No dependency changes.

## Technical Constraints

Use the existing bounded page and selected group. Preserve the timeline page, sample, source segment, mode and held Enter guards. Do not store raw text or add IPC.

## Acceptance Criteria

- Immediate and retried returns reach the retained pattern on its actual global page, including a row other than the first.
- A recoverable failure offers focused retry only while the return owns focus. An abandoned return or retry cannot take focus from newer work on late success or failure.
- Existing minute, paging, frequency, reader and recovery paths remain usable.

## Test Cases

Exercise direct return, temporary failure and manual retry, held Enter, delayed success and failure after leaving and revisiting the heading, evidence identity and bounded request counts.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs178-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs178-recovery-1
git diff --check
```

Compare the FS-177 binary and rebuilt Windows app with the small FS-177 frequency fixture. Check focus, geometry, retained sample, reads and late replies in isolated WebView2 profiles. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed. Seven of nine focused frontend cases failed before the fix. All nine passed afterward, with 377 frontend tests and 88 portable navigation tests passing in total. The rebuilt Windows app passed all 163 navigation checks with identical results to FS-177 and eight recovery checks across four formats.

In the 11,544-byte Logback frequency fixture, select 00:03, orders.Global and its last sample in hex. Return to the whole file with Enter or a pointer. In FS-177, Tab from the heading reached the highest-frequency control. The fix put focus on visible row 40 of 43 at 660 × 520, 691 × 520 and 1280 × 768. Repeated Enter kept the sample, then ArrowUp moved to row 39. The source element and marked bytes remained unchanged. Only pattern page 2 was requested, once per attempt.

A local probe held the actual global page reply and optionally replaced it with a retryable error. Failure focused retry and manual recovery focused the retained row. During a pending return or retry, focusing the source and pressing Escape kept the heading focused and visible after delayed success or failure. FS-177 redirected a retried result to the row or retry button in this sequence. All eight fixed runs passed 34 state checks in total. All twelve probe inputs including the four baseline runs matched their digests and allowed exclusive locking after exit.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

A heading can regain focus for another reason while a previous page request remains pending. Reusing the page index alone can also confuse scoped and global results.

## Open Questions

None.

## Review Focus

Review ownership of focus across page changes, transient errors and reader returns, including the case where the first global entry differs from the selection.

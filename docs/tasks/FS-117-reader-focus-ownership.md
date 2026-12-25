# FS-117: Respect a new reader entry during an earlier source request

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the keyboard user's latest reader entry in place when an earlier jump or retry finishes.

## Context

A pending jump uses the stable original-source heading while the page loads. The same heading is also the destination of Ctrl+Enter from the selected pattern and the FS-116 return action. Checking only the active element at completion cannot distinguish continuous ownership from leaving and returning before the response. Clearing the entire pending target would lose the exact reveal on retry.

## In Scope

End a pending request's right to transfer focus when the user leaves the heading. Preserve the requested destination independently, including when retrying manually. Cover the race with deferred responses and real keyboard navigation.

## Out of Scope

Global focus handling, new actions, shortcuts or permissions, changes to results or file operations, changes to IPC, automatic retry, dependencies, large files or performance measurements.

## Dependencies

FS-065 explicit entry, FS-066 exact byte jumps, FS-075 retry focus, FS-111 Escape, FS-114 local destinations and FS-116 return to retained evidence.

## Technical Constraints

Keep the current one-page requests and 200 ms open progress interval. No listener outside the reader, timer, retained origin or history. Keep current data and terminal invalidation authoritative. A focus change must neither discard a valid page nor trigger a query.

## Acceptance Criteria

- After a pending page or byte jump or an explicit retry, Escape to the pattern followed by Ctrl+Enter must leave focus on the reader heading even after a late success or retryable failure. Do not scroll the window back to the original target. Keep the new entry visible. The same rule applies to leaving for file actions and returning through the failed switch alert.
- Continue to publish the current page and position the source pane internally at the correct token or marker. Keep sample, mode, scope and exact retry destination. Explicit reader actions can reveal the target or retry button without triggering another command.
- Continuous heading focus after a jump or a fresh manual retry still reveals and focuses its intended result or retry. New actions replace older intent. No automatic retry, late focus change after supersession or extra page read.
- Preserve file lifecycle, ordinary paging, explicit return and terminal session behavior. Reproduce the old failure in a packaged compact and wider window.

## Test Cases

A byte jump across pages, explicit segment navigation, successful and failed ordinary retry, failed byte jump followed by retry, returning after a failed replacement, stale and superseded replies and uninterrupted success.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs117-nav-1
git diff --check
```

Hold individual bounded source replies in an isolated Windows WebView2 test document. Use real keys to leave and re-enter before completion, compare old and new focus and viewport position, and check exact content and invocation counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- All six new cases failed on FS-116 at the heading focus assertion. All 179 frontend tests, 34 driver tests, formatting, lint, type checks, builds, 95 packaged navigation checks and the diff check passed with this change.
- At 660×520 and 1280×768, use the last sample of a 36,840-byte synthetic log and delay delivery of the real reply for byte 31,436. Press Escape and Ctrl+Enter, then deliver the reply. FS-116 moved focus to the pane and scrolled the window from 785 to 1,284 and from 191 to 605 pixels respectively. Locking one fixture byte to cause a temporary read failure moved focus to Retry on the old build.
- The updated Windows build passed 51 checks per size across 12 paths, including both ordinary and exact-byte retries, a segment jump and return after a native picker capacity failure. On all eight re-entry paths per size focus stayed on the heading and the window did not move on completion. For the byte jump the internal hex pane still positioned byte e7 at the requested offset on [26665, 34857), with scrollTop of 4,058 and 1,979 respectively.
- Explicit navigation to the marker or retry control worked without a new request. Uninterrupted jumps, failures and manual retry kept the original focus transfers. No extra command followed any of the delayed replies.

## Expected Files

Source panel, desktop frontend tests and this task.

## Risks

Losing the internal destination when relinquishing focus, reactivating a stale jump, suppressing a new retry or letting a delayed page scroll the window away from the user.

## Open Questions

None.

## Review Focus

Focus lifetime across re-entry, independent target lifetime, explicit rearming, real key dispatch, normal read sequencing and reply isolation.

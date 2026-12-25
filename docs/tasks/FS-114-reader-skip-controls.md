# FS-114: Skip reader controls to reach the current evidence

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let a keyboard user continue reading the current page or inspect its confirmed byte without tabbing through all metadata, sample, navigation and warning controls.

## Context

Ctrl+Enter from a pattern immediately focuses the stable evidence heading. Delaying this until data arrives could move focus after a user has returned to the list. Reusing Ctrl+Enter inside the panel would also overlap selection commands. Keep explicit entry and the first return action, then offer a local button next to it.

## In Scope

One local action to reveal the current source, its confirmed marker or the existing source retry. Include focused tests and Windows keyboard and pointer verification.

## Out of Scope

New shortcuts, changes to Tab order among existing actions, automatic entry on completion, automatic retry, evidence requests, history, dependencies or permissions. Keep all existing mode, copy, selection and input behavior.

## Dependencies

FS-065 reader entry, FS-075 retry, FS-082 held keys, FS-109 range, FS-111 return, FS-112 byte readout and the FS-113 smoke.

## Technical Constraints

Use the existing source and retry refs and current read result. No retained node across reads, timers, extra state, listeners, data copies or new IPC. Keep ordinary entry on the heading and return available first. Use the existing byte reveal behavior only for a confirmed target.

## Acceptance Criteria

- After explicit reader entry, reach a clearly named action using two Tabs when data is ready. Activating it focuses and reveals the current text or unmarked hex page without resetting its scroll position, changing mode, sample, minute, selection or draft, or making a request.
- When a confirmed byte is present, identify the destination as the marker. Restore the exact marked byte and status if scrolled away. Use the confirmed address even with a changed or invalid draft. Keep the original range, sample and page. Continue arrow navigation and Escape return.
- Disable the action while pending or without a usable destination. On a retryable error the action focuses and reveals the current retry button only. Neither transfer nor held Enter triggers a retry. An explicit fresh retry continues to work. Never redirect focus after a user moves away or resolve an old page into a new target.
- Keep the return action and sample controls accessible. Check compact and wider layouts with keyboard and pointer input, including a page with several warnings or annotations.

## Test Cases

Text, unmarked hex, non-ASCII marker and range, a changed draft, nonzero page scroll, button repeat, loading, temporary and non-retryable failures, manual retry, stale responses, a different sample and pattern, compact and wide windows.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs114-nav-1
git diff --check
```

Compare the path from the heading on Windows WebView2 before and after the change with a small synthetic log. Check focus, marker, scroll, tab count, layout and calls. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Three focused cases failed on the previous build and passed with the action. All 166 frontend tests, 34 driver tests, formatting, lint, type checking, both builds and the diff check passed. The 95 Windows checkpoints matched the FS-113 report.
- At 660×520 and 1280×768 the same 19,944-byte fixture included two samples, class and header actions, two invalid sequences and three direction controls. From the heading, FS-113 required 21 Tabs to the plain text pane or 26 with a located range. Both left a scrolled-away marker out of view. Each new run passed 20 checks with 40 trusted keys and 11 trusted clicks. Two Tabs and Enter reached the source or confirmed byte.
- Keyboard and pointer actions preserved plain scroll, revealed bytes 4,621 and 4,622 within [4621, 4629), and retained drafts 123 and 00 including the validation error. Navigation added no reads. With a delayed temporary failure injected, held Enter transferred focus without triggering retry. Only a fresh Enter retried the sample.
- A separate local return probe initially matched the new skip action by substring. Restricting it to the actual retry button inside the error panel restored both 39-check runs at 660×520 and 691×650. The tracked driver already uses the error panel.

## Expected Files

Desktop investigation, tests, styles if necessary and this task.

## Risks

Stealing focus after a late response, jumping to stale data, a held Enter triggering a new read, resetting scroll when there is no marker or losing sight of an offscreen byte.

## Open Questions

None.

## Review Focus

Navigation ownership, unavailable destinations, reveal geometry, retained state, input behavior and extra requests.

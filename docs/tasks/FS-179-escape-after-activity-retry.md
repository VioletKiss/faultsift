# FS-179: Return from a pattern activity retry with Escape

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the reader's existing Escape shortcut usable while a pattern activity retry owns focus.

## Context

FS-093 keeps focus on the activity region during a manual retry and on success. This avoids activating a minute when Enter repeats. The FS-111 reader handler recognizes its heading, source and buttons, leaving Escape unavailable on the focused region. A result without timed events has no minute button to tab to.

## In Scope

Include the reader's own activity region in the local return shortcut. Cover pending, successful and failed replies, including a summary with no minute actions.

## Out of Scope

Changes to activity lookup, neighbor controls, automatic retries, new shortcuts, layout, data contracts or release work.

## Dependencies

FS-065, FS-093, FS-111 and FS-178. No dependency changes.

## Technical Constraints

Use the existing reader return destination and event guards. Keep the region outside normal tab order and do not bind a global listener. No additional IPC or retained evidence.

## Acceptance Criteria

- A fresh plain Escape from the focused activity region reveals the selected pattern, or the existing patterns heading fallback when its page is unavailable.
- A late activity success or error cannot redirect focus after return. A retry that stays in the region keeps FS-093 behavior.
- Preserve native selection, editing, composition, modified or repeated keys, prevented events, focus outside the reader, current scope and evidence. No extra requests.

## Test Cases

Cover waiting and restored regions, untimed summaries, delayed activity success and failure, ignored key variants, selection, unchanged evidence and exact calls. Verify adjacent-minute navigation remains outside the shortcut.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs179-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs179-recovery-1
git diff --check
```

Compare the previous and rebuilt Windows applications in isolated WebView2 profiles with small synthetic Logback input. Use real keys with a delayed or failed activity response and check visibility, focus, retained evidence and request counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed. Four of six focused tests failed on FS-178 and all six passed on this change. All 379 frontend tests and 88 portable navigation tests passed. The Windows release passed 163 navigation checks with the same results as FS-178, plus eight recovery checks across four formats.

For the keyboard comparison, use the 11,544-byte FS-177 Logback input. Select orders.Global or the untimed orders.Peer, reject the first activity reply with a temporary error, select the last sample in hex and press Enter on retry. Delay the real reply. FS-178 ignored plain Escape while pending and after either summary loaded. At 660 × 520, 691 × 520 and 1280 × 768 the rebuilt app returned to a visible selected row. Six runs covered pending and restored states, late success and temporary failure, a non-retryable error, selected text, Ctrl+Escape, key repeat and re-entry with Ctrl+Enter.

In two additional runs, hold the global pattern page after returning from 00:03, retry activity and press Escape. The patterns heading remained visible and focused after activity succeeded or failed and the page arrived. Across the eight fixed runs, 56 state checks passed. Only the requested activity retry was issued after the initial setup, with unchanged original element and marked bytes. The eleven probe inputs including the three baseline runs matched their hashes and allowed exclusive locking after exit.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

A selector based on translated labels or the ready-state style would miss loading and failure states. Broad key handling could interrupt a draft or copy operation.

## Open Questions

None.

## Review Focus

Local keyboard handling, exact event targets, delayed replies, focus ownership and request counts.

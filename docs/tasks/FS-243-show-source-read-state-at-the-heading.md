# FS-243: Show source read state at the heading

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make it clear why the source shortcut is unavailable while the investigator is at the reader heading or changing samples.

## Context

The reader heading can be several screens away from the underlying read notice when previews, classes and activity wrap. The disabled shortcut currently says 跳到原文 both during a read and after a failure without a retry. Automatic scrolling would interfere with reader entry and the sample controls. Another live announcement would duplicate the existing feedback. Use the existing four-character control to explain the state in place.

## In Scope

The disabled heading shortcut's label and presentation, native scroll margin at sample buttons, keyboard guide, focused interaction tests and Windows observations. Keep all active destinations and detailed messages.

## Out of Scope

Changing retry eligibility, focus, shortcuts, tab order, request handling, the original loading and failure regions, other panels, dependencies, large logs or releases.

## Dependencies

FS-065 keyboard entry, FS-075 explicit recovery, FS-114 skip action, FS-219 pager feedback, FS-240 sample selection and verified FS-242.

## Technical Constraints

Derive the label directly from the existing read state. Keep native disabled behavior. Use no new state, listeners, timers, extra IPC or live regions. Preserve the 200 ms file-open interval and existing bounded reader.

## Acceptance Criteria

- At the heading, a pending source read shows 正在读取, including initial entry, page or sample change, absolute lookup and retry. A failure without a retry shows 读取失败. Keep the same disabled button, readable at normal contrast, outside keyboard traversal and distinct from active actions.
- A retryable failure still offers 跳到重试. It only transfers focus. Ready text and unmarked hex offer 跳到原文, and confirmed byte results offer 跳到标记. Stale replies must not change the current state.
- Preserve the detailed source notice and failure text, focus and existing evidence controls. No extra reads or horizontal overflow. Check heading and selector stability during a held response and after delivery, with long metadata in a compact window.

## Test Cases

Keyboard reader entry, pending and failed reads, retry, stale completion, sample change, text, hex and a marked destination. Check real compact and split windows with the detailed message outside the viewport.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs243-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs243-recovery-1
git diff --check
```

Compare the verified build and candidate in WebView2. Hold real host responses and release them normally or as controlled failures. Check heading feedback, geometry, keyboard focus, source contents, call counts, hashes and exclusive locks on exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Five focused tests failed before the change. Ten relevant cases passed afterwards. All commands above passed with 540 frontend tests, 116 portable checks, 203 unchanged Windows observations and eight recovery checks. Seven navigation hashes matched with 14 exclusive locks.

Four Windows comparisons used a 49,320-byte Spring log with long previews and exception names at widths 660, 691, 960 and 1280 px and a height of 520 px. The old control read 跳到原文 in both unavailable states. At 660 px the initial notice extended to y=540 and the failure to y=565. When moving focus to the selector during byte lookup at 960 px, the shortcut started at y=−7. With the sample scroll margin it began at y=9.

The updated reader showed 正在读取 and 读取失败 at full opacity on the same disabled node. The heading, selector and shortcut retained their document positions across 11 states per run. The shortcut was visible at heading and selector focus, including when the detailed notice was completely offscreen. Retry transfer, explicit retry and marker recovery at byte 10001 kept focus ownership and exact evidence. Both versions used four page reads and one absolute lookup per run. All eight comparison input hashes and exclusive locks passed.

## Expected Files

Desktop reader, scoped styles, keyboard guide, tests and this task.

## Risks

Moving the sample controls, reading a dim label as an enabled action, duplicating status announcements or leaving a stale destination visible.

## Open Questions

None.

## Review Focus

Stable native control identity, truthful unavailable states, unchanged live regions, focus and exact requests.

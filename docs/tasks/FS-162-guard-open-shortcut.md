# FS-162: Respect keyboard ownership before opening a file

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a reader, draft or error recovery action usable when another keyboard chord includes the open key.

## Context

The window listener currently accepts any O with Control or Meta. In the previous packaged build Ctrl+Shift+O, Ctrl+Alt+O and even an already consumed Ctrl+O started a new request. This dismisses existing file feedback and can interrupt input. Removing keyboard open inside inputs would break intentional use from the byte draft. Narrow recognition at the current shortcut boundary.

## In Scope

Only the existing open shortcut, its default handling and tests for request ownership and retention.

## Out of Scope

New shortcut bindings, text processing, disabling ordinary opening from inputs, changing the picker, cancellation, request protocol, progress, lifecycle focus, other navigation actions or dependencies.

## Dependencies

FS-040 keyboard open, FS-074 focus, FS-095 repeat guards, FS-098 replacement smoke, FS-116 failed switch recovery and FS-161 native reader navigation.

## Technical Constraints

Use the existing window listener. Check the reported key, independent of physical key position. Leave an ignored event untouched. No additional listeners, timers, state, reads, IPC or changes to 200 ms progress sampling.

## Acceptance Criteria

- Only an unconsumed, non-composing O with exactly one of Control and Meta and no Alt or Shift triggers open. Preserve lowercase and uppercase variants and intentional use from the reader, fields and landing page.
- Do not begin registration, clear the file alert, interrupt composition, reset a draft, change focus or suppress handling by other controls for an unrelated chord or a key already handled elsewhere.
- Continue to consume the recognized shortcut on repeat or while busy without starting another operation. A fresh activation after release still works. Keep opening, cancellation, successful replacement and failure recovery behavior.

## Test Cases

Ctrl, Meta, both together, Shift or Alt in addition, ordinary letters, unrelated keys, prevented input, composition, Caps Lock, repeat, in-flight operation, retained error, edited byte address, ordinary keyboard and pointer picker flow.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs162-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs162-recovery-1
git diff --check
```

Compare native key dispatch at compact and wide sizes in Windows WebView2. Use a small synthetic log and gate new picker requests inside the test document. Check default handling, invocation counts, active control, prior error and evidence. Verify normal picker recovery separately. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Two component regressions failed before the guard. All 12 focused cases and all listed commands then passed, including 307 frontend tests, 62 driver tests, both builds, 148 Windows navigation checks, eight recovery checks and four profile fixtures.

At 660×520 and 1280×768, use the FS-158 Logback fixture, byte 5403 and the draft 307. Dispatch trusted keys in WebView2 from the source, input and failed replacement alert. The initial open used the picker. Subsequent picker replies were gated in the isolated document. Adding Shift or Alt, combining Ctrl and Meta, or consuming the event before it reached the window caused 36 unwanted open attempts on FS-161, including 12 that dismissed prior errors. None occurred on the new build. All 12 plain shortcuts issued one begin_open and one open_log each. All six repeat controls issued neither. Composition and uppercase without Shift were checked in component tests.

A separate comparison covered five positions at five window sizes during replacement progress, failed cancellation, retry and completion. All 25 matched the previous focus, geometry, scroll and evidence. As before, while Cancel is focused the sticky banner can temporarily cover the byte readout in short windows. All marked readouts were visible again on completion. The shortcut guard does not change layout.

## Expected Files

Desktop shell, frontend tests and this task.

## Risks

Intercepting editing keys, suppressing other shortcuts, losing the existing Meta binding, repeat activation or failing to consume legitimate opens.

## Open Questions

None.

## Review Focus

Shortcut ownership, valid activation versus default cancellation, composition and repeat, data and focus retention and absence of unrelated behavior changes.

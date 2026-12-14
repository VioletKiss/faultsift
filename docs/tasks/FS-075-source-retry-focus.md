# FS-075: Return keyboard focus to recovered source evidence

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0008

## Goal

Continue reading the same evidence with the keyboard after a temporary source read failure.

## Context

FS-074 addresses the native file lifecycle. Inside a ready investigation, retrying a failed source read removes the retry button. Explicit jumps already use a stable reader heading and a precise target. Ordinary retries can leave focus on the document body. A timer or automatic focus on every successful page would interrupt pagination and user navigation. Use the existing explicit retry and source request lifecycle.

## In Scope

Manual retry of the evidence read, focus on success or repeated failure, original target continuity and regression tests.

## Out of Scope

Other panels, new keyboard shortcuts, automatic retries, changes to command or file access behavior, error classification, dependency or permission changes.

## Dependencies

Continue verified FS-074. Preserve FS-044 recovery, FS-056 paging controls and the existing target-specific source navigation.

## Technical Constraints

Only retry the requested source read. Preserve the current sample, page or exact byte request, mode, group and minute. No polling, timers, new reads or focus effects on ordinary page loads. Retain the current source hook's obsolete-response checks.

## Acceptance Criteria

- On explicit source retry, hold focus at the reader heading during the read. If the user stays there, focus and reveal the restored source on success. Keep the exact existing mark or jump destination for target-specific retries.
- If a manual retry fails transiently again, keep the next retry action visible and focused so it is usable from the keyboard. Avoid retry loops and duplicate reads.
- Respect a deliberate focus move while waiting. Do not allow a superseded retry or a reply from an old sample, pattern or session to move focus or publish obsolete evidence.
- Leave ordinary source paging, existing error and stale recovery, early focus on explicit reader entry and evidence rendering intact.

## Test Cases

Initial source and contextual pages, failed second attempt, last sample in hex, moved focus, changed selection, late completion, targeted jump retries and retained page controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Use a small Windows fixture and temporary byte lock to observe a real failed read, repeated retry and successful keyboard recovery. Repeat standard navigation and recovery. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

With a 28,403-byte fixture the FS-074 build left focus on the document body after ordinary retries. The updated Windows release build passed 14 checks each at 660 × 520 and 691 × 650. Temporary locks exercised the first text sample, the next hex page of the last sample, an exact byte and subsequent context. A second failure returned focus to Retry. After unlocking, Enter revealed the original page and restored the exact byte marker where applicable. Ordinary paging kept focus on its button. The same executable passed 25 standard navigation checks, eight recovery checks and four format fixtures.

## Expected Files

Investigation view, frontend tests and this task.

## Risks

A removed button losing focus, a retry stealing focus after a different action, incorrect jump positioning and stale completion.

## Open Questions

None.

## Review Focus

Explicit action ownership, repeat failure, scope and sample identity, precise destination, stale result protection and bounded reads.

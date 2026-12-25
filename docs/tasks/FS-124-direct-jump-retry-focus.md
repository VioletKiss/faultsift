# FS-124: Focus retry after a failed direct result jump

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let a keyboard user retry the first failed read after submitting a result page number or locating a minute's highest-frequency pattern on another page.

## Context

Arrow turns and explicit retries carry focus through the result heading to the retry control. A direct jump also parks on the heading, but does not register that transfer. On its first temporary failure Enter on the heading cannot retry. Focusing every newly mounted retry control would interrupt unrelated work in the other panel.

## In Scope

Track explicit cross-page jumps in the existing result focus handling for timeline and pattern page numbers and the scoped frequency action. Cover loading, temporary errors, recovery and ownership with targeted tests.

## Out of Scope

Changing selection or retry policy, backend commands, auto-retry, ordinary initial and scope loads, source segment navigation, new controls, global keyboard handlers, dependencies and large-file tests.

## Dependencies

FS-047 direct result jumps, FS-061 scoped frequency, FS-076 arrow turns, FS-082 held Enter and FS-089 manual retry destinations on the verified FS-123 baseline.

## Technical Constraints

Use panel-local focus, existing page and scope identity and current reply. Do not retain extra rows, add timers, change existing page sizes or query more data. Preserve the 200 ms progress policy.

## Acceptance Criteria

- During a cross-page result jump keep the existing heading focus. On the first retryable failure, if focus is still there, reveal and focus that panel's retry button. A held Enter reaching the button must not trigger another request. Require deliberate retry.
- Repeated failures return to retry. A recovered numeric jump uses the normal result entry without implicit activation. A recovered frequency jump selects and reveals exactly the intended scoped pattern once and opens its normal evidence.
- Respect moved focus, superseding scope changes, stale responses and session retirement. Do not claim unrelated failures. Preserve successful direct jumps, validation, same-page behavior, arrow destinations and sample segment behavior.
- Keep the requested page and scope, unchanged request counts and visible focus in compact windows.

## Test Cases

Both panels, a minute-scoped highest-frequency target after the first 20 rows, direct form submission, initial and repeated retryable errors, fresh and repeating Enter, delayed failure after moving to another control, supersession, recovery and normal success.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs124-nav-1
git diff --check
```

Use an isolated small synthetic Windows fixture at 660×520 and a second size. Compare old and new focus after locking a pattern preview byte for numeric and highest-frequency jumps. Check a held Enter, repeated failure and successful recovery after unlocking. Exercise a failed numeric timeline jump using a simulated transport failure if needed. Check original file bytes and lock cleanup. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 189 frontend tests, 39 driver tests and two runs of 106 Windows navigation checks. Three targeted cases failed against the preceding UI and passed after the change.

At 660×520 and 691×650, each WebView2 build ran nine checkpoints and 14 recorded invocations per window on a 13,104-byte log. Both pattern paths used real preview byte locks. The timeline transport failures were simulated. On the previous build all three first failures left focus on the heading. The new build revealed retry with a visible focus indicator on both failures. Held Enter made no extra request. Fresh retries recovered to 00:16 and orders.Case31 without selection, and to the scoped orders.Case49 with exactly one source request. All four fixture hashes were unchanged and exclusive locks could be reacquired after exit.

## Expected Files

Desktop investigation, relevant frontend tests and this task.

## Risks

A stale destination stealing focus, an extra read from key repeat, first failure recovering to the wrong row, an ordinary successful numeric jump selecting evidence or an unrelated initial failure moving focus.

## Open Questions

None.

## Review Focus

Panel-local ownership, first versus subsequent failures, unchanged successful navigation, precise request counts and keyboard continuity.

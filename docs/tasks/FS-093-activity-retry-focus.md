# FS-093: Keep keyboard focus through activity read recovery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep keyboard position in pattern activity and adjacent active minutes when a user retries a failed lookup.

## Context

FS-089 covered paged lists. Both remaining pattern summaries remove the focused retry button on activation. A failed step can also remove the focused direction. Moving to a timeline or source heading would interrupt the local task. Focusing a recovered action could jump to another minute before the user releases Enter. Keep the local region as a non-actionable destination with Tab access to its actions.

## In Scope

Focus on retry, repeated failure, successful and untimed summaries, failure of a focused neighbor step, and focus ownership while waiting. Add targeted component and small Windows checks.

## Out of Scope

New keyboard shortcuts, automatic retries, new commands or dependencies, changing read policy, timeline or pattern selection, data analysis, the progress interval, or large-file testing.

## Dependencies

Continue FS-092. Preserve FS-049 activity, FS-050 adjacent minutes, FS-081 spacing, FS-082 deliberate retries and FS-089 list recovery.

## Technical Constraints

Use existing bounded replies, selection lifetimes and keyboard protections. No polling, global event listeners, extra IPC, new tab stops or changes to Tauri permissions. Keep the layout at compact widths.

## Acceptance Criteria

- An explicit retry keeps visible focus in its own section while loading and on success, including when no minute is available. Tab can reach restored actions. A repeated Enter must not select a minute or retry again.
- On a further retryable failure, reveal the new retry action. A failed focused neighbor step also leads to recovery. Ordinary successful steps keep the same direction button focused. A terminal read error offers no retry.
- Initial loads and late responses after the user leaves must not pull focus. Keep session invalidation and obsolete reply handling, with independent recovery when both summaries fail.
- Preserve selection, sample, source position and exact request counts on retry.

## Test Cases

Initial failures, explicit retry, delayed success and error, repeated failure, non-retryable response, untimed data, neighboring steps, held Enter, navigation elsewhere, a new selection and stale sessions.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs093-nav-1
git diff --check
```

Compare the baseline and fixed Windows builds with small synthetic data at 660 × 520 and 691 × 650. Simulate transient command failures only in the isolated test document and exercise native keyboard activation. Verify focus, visibility, preserved evidence and intentional recovery. Require independent review and Windows, Ubuntu and frontend CI for the pushed commit.

All 127 frontend tests, 18 driver tests and 50 standard Windows navigation checks passed. The separate Windows comparison used a 575-byte Spring Modern log with one pattern over five minutes. Select minute two and the pattern. Reject both activity commands in the test bridge. For each, hold Enter through another failure and then retry successfully. Step to minute three normally, fail the next lookup at minute four and recover there.

The old build lost focus to the document body on all five retries and on the failed step at each size. The fixed build passed 21 observations per size, including three Tab transfers, visible focus, no extra requests on repeated Enter and unchanged source, sample and input hash. Successful calls went to the actual backend. The simulated errors exercised the UI recovery path only.

## Expected Files

Desktop investigation view, focus styling, frontend tests and this task.

## Risks

Losing focus to the document, an unintended minute change on key repeat, moving focus from another panel and exposing stale neighbor controls.

## Open Questions

None.

## Review Focus

Local focus ownership, recovery after a second failure, successful ordinary steps, stable evidence and no extra reads.

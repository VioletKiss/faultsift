# FS-212: Allow a retry after an unconfirmed cancellation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep cancellation usable if the desktop bridge resolves the cancel command with a payload that does not acknowledge the request.

## Context

The host returns unit from cancel_open and the bridge exposes a void completion. The UI accepts every resolved value, so even a substituted error object can freeze sampling and disable Cancel for the remaining duration of a scan. The Windows driver also substitutes true for unit on a successful retry. A transport anomaly should not decide whether the file opens.

## In Scope

Handle a non-unit cancellation acknowledgement as unconfirmed for first opens and replacements. Offer a manual retry. Correct the controlled cancellation reply in the maintained Windows driver and exercise a malformed resolved reply after the existing rejection and EOF checks.

## Out of Scope

Registration and close semantics, host changes, new commands, automatic retries, new timeouts, changes to scan throttling, dependencies or release work.

## Dependencies

Verified FS-211. FS-042 progress and cancellation, FS-095 repeat handling, FS-204 unit acknowledgement, FS-206 replacement driver, FS-209 readout protection.

## Technical Constraints

Only null and undefined acknowledge cancellation. Do not inspect or echo malformed success payloads. Keep the existing structured rejection path and do not infer a terminal state from the acknowledgement. Keep a single cancel attempt at a time and reuse the same request for manual retry. Keep 200 ms sampling, exact readings, previous evidence and original focus safeguards.

## Acceptance Criteria

- While awaiting acknowledgement freeze the reading and disable repeated cancellation. Keep waiting for the worker after a valid acknowledgement.
- After any non-unit resolution, show “未能确认取消请求，可重试。” and re-enable Cancel on the live request. Resume best-effort sampling with the previous reading and filename. Do not move focus from a different control or issue an automatic retry.
- A manual retry clears the notice. A successful publication or cancellation can still win the race. Late replies must not affect a subsequent request. Preserve the existing failed-command diagnostic on rejection.
- Preserve all 182 earlier navigation records in order. Verify the new unconfirmed case at EOF, followed by a real unit-shaped completion, held Enter and restoration of the retained evidence. Obtain two matching Windows runs at 183 checkpoints. The previous build must fail after 123 matching observations.

## Test Cases

Resolved boolean, string, number and structured error values. Normal unit and void completion, rejected cancellation, late acknowledgement and progress, retry after uncertainty, empty or large counters, finalization, focus changes and continued keyboard protection.

## Verification

```text
node --check docs/acceptance/desktop/replacement.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
pnpm exec prettier --check docs/acceptance/desktop/replacement.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs212-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs212-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs212-recovery-1
git diff --check
```

Use a controlled replacement on a small Windows fixture. Compare report order, hashes and file release. Run the previous build as a negative control expecting failure at the new acknowledgement check.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs212/baseline/faultsift-desktop.exe target/fs212-before-212
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Seven targeted frontend cases failed on the previous build. All listed checks passed on the updated implementation, including 479 frontend tests, 98 portable checks, the locked release build and eight recovery observations. Timed tests verified a frozen reading during cancellation, resumed polling at the next 200 ms opportunity after an unconfirmed reply, reuse of the request and no sampling after a unit or void acknowledgement. Late replies left the next open unchanged.

The FS-211 Windows control timed out waiting for retry after 123 matching observations. Both candidate runs produced the same 183 observations, preserving the original 182 in order. At EOF a resolved error-shaped object yielded only the fixed notice. Cancel regained focus, the marker stayed visible and a manual retry acknowledged with null waited for worker settlement. Holding Enter did not activate the restored control. Verified executable and fixture hashes for all four navigation reports, with two exclusive open and lock cycles per input after exit. The controlled bridge verifies UI behavior only.

## Expected Files

Desktop open progress and frontend tests, Windows replacement helper, navigation tests and runner, acceptance guide and this task.

## Risks

Revealing a malformed diagnostic, resuming a confirmed cancellation, double cancellation, losing the retained investigation or ignoring a winning publication.

## Open Questions

None.

## Review Focus

Exact acknowledgement type, one pending attempt, safe notice and retry path, request isolation, valid unit in the driver and retained byte visibility.

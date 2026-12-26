# FS-204: Validate the acknowledgement before retiring a closed file

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a manual way to release the file when an unexpected close response leaves the host outcome uncertain.

## Context

FS-167 handles rejected close calls by checking the same session ID once. Both calls also accept any resolved payload as proof of closure. A substituted false or an unrelated object can therefore remove the investigation and the only close action while the native document is still open. This is a controlled bridge fault. The native command returns unit on successful release.

## In Scope

Validate both close acknowledgements and exercise the existing confirmation and manual retry paths. Retain support for the unit reply (null) and the desktop bridge's void completion (undefined).

## Out of Scope

Changing host commands, retrying other actions, status queries, timers, new messages, automatic reopening, sampling, release artifacts or performance work.

## Dependencies

Verified FS-203, FS-167 close recovery, FS-095 held-key handling and the host compare-and-close operation on a non-reused session ID.

## Technical Constraints

Preserve the captured decimal ID, the active guard and the pending UI across one sequential confirmation. Do not inspect or display unexpected payloads. No new command, scan, dependency, log data or retry loop beyond the existing two-call limit.

## Acceptance Criteria

- Only a unit or void completion or a rejected sessionExpired confirms release. Preserve a structured non-expiry rejection on the first call as a definitive failure with no automatic retry.
- Treat any other resolved value, including a resolved error object, as unconfirmed. After an inconclusive first attempt issue exactly one confirmation with the same ID. Keep the pending state and block Ctrl+O.
- If the confirmation remains uncertain, retire the reader and focus the existing manual retry. A repeated Enter must not activate it. A fresh retry can release the retained ID or confirm expiration. Keep normal close to one call.

## Test Cases

Resolve a boolean, a string, a number or an object in place of unit on the initial call or the confirmation. Exercise rejected and malformed combinations, expiry, valid completion, a large decimal ID, held focus and manual retry. Check a real file still held and one already released by the host.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo test -p faultsift-desktop --lib cancel_failure_replacement_and_stale_handles_do_not_mix_sessions
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs204-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs204-recovery-1
git diff --check
```

Use an isolated 660 × 520 Windows WebView with a real small log and controlled close replies. Compare the baseline and candidate while the program is still running. Check exclusivity, keyboard focus, command counts and IDs, then verify file digests and exclusive locks after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The five added cases failed against FS-203. All listed commands passed after the fix, including 453 frontend tests, 95 portable navigation tests and the Rust stale-session check. The release build preserved 176 Windows navigation observations and passed eight recovery checks across all four profiles.

A native picker opened a 7,204-byte Logback fixture. At byte 5403 with draft 307, the baseline returned to the landing page without a retry while Windows still denied exclusive file access. This happened both for a substituted false without host delivery and for a dropped request followed by a resolved expiry object.

Eight candidate runs used the same compact viewport and fixture. The normal path received null from one close. A substituted false led to a same-ID close. A string after real release led to a same-ID expiry. A delayed confirmation blocked Ctrl+O. A structured refusal retained the draft. Two invalid replies or a rejection followed by an invalid reply left a focused manual retry, including when the host had already released the document. Repeated Enter did not trigger the retry. Fresh Enter confirmed closure. All eight runs allowed exclusive read/write access and a byte lock after final close while the app was running. The ten inputs retained their hashes and passed exclusive locking after exit.

## Expected Files

Desktop App shell, frontend regression tests and this contract.

## Risks

Overlooking the confirmation path, accepting a resolved error as a rejection, needlessly retrying valid closes, losing the last handle or reactivating a retired document.

## Open Questions

None.

## Review Focus

Both acknowledgement boundaries, strict unit handling, exact retry bound, continued action guard, release evidence and absence of raw diagnostics.

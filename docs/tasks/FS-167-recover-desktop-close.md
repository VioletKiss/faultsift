# FS-167: Recover from lost desktop close replies

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Finish a user-requested close after a single transport failure and keep an uncertain session out of the investigation.

## Context

On FS-166 a successful close_log followed by a lost reply left a reader at byte 5403 with a draft of 307. The UI reported close failure even though the host now rejected a query for the same session as expired. Simply discarding a session on every rejection could leave a file open without a retry action. A status query alone could race a delayed close. The existing command atomically compares a non-reused session ID before releasing the document. Repeating it once with the same ID covers both lost requests and lost replies.

## In Scope

One bounded confirmation of an explicit close, using close_log itself. Keep a manual close retry for an unresolved outcome without presenting the file as current. Verify compact keyboard behavior and real host release.

## Out of Scope

Automatic close after an open failure, automatic reopen, background retries, timeouts, new commands, changes to Rust, progress sampling, core analysis, permissions or release.

## Dependencies

ADR-0008, FS-044 recovery, FS-074 focus, FS-095 repeat protection, FS-116 error actions, FS-166 command failure classification and session isolation.

## Technical Constraints

Use the captured decimal ID unchanged. No inferred ID, status read, scan, additional document, path or timer. Keep the guard continuously active through both calls. Keep the 200 ms sampling interval unchanged. Only the user can start another attempt.

## Acceptance Criteria

- Success or sessionExpired on either call ends the investigation, restores focus to Open and releases the guard. A structured non-expiry rejection on the initial call for an ordinary document preserves the current reader, draft and existing manual retry focus path. Do not replay a structured error.
- Only an unstructured rejection permits one sequential repeat for the same ID. Preserve the pending close label and disable file operations, including keyboard shortcuts. No picker or investigation reads for verification.
- If neither attempt confirms release, retire the investigation and keep just the ID for a clearly labelled manual close retry. Do not expose diagnostics or revive a document based on a later error. Warn about possible file occupancy. Keep keyboard focus usable, block held Enter, and allow explicit file selection. Cancellation or an ordinary open error must not discard an unresolved close. Successful opening retires the previous close target.
- Ignore late reads from the retired session and never close the new document with the old ID. Keep existing open recovery and desktop smoke behavior.

## Test Cases

Undelivered call, lost acknowledgement, confirmed closure, expiry, ordinary command rejection, unresolved second reply including a structured rejection, pending close, retry and deliberate replacement, cancelled replacement, repeated Enter, late reads and a decimal ID above the JS safe integer range.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs167-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs167-recovery-1
git diff --check
```

Compare the FS-166 executable with the new build in an isolated 660 by 520 Windows WebView using the Logback break fixture, a real picker and intercepted close calls. Check session expiry, focus, compact layout, precise command count and explicit retry after double failure. Require independent review and green Windows, Ubuntu and frontend CI for the exact pushed commit.

## Local Evidence

All listed commands passed on Windows, including 331 frontend tests, 71 portable navigation checks and the existing Rust stale-handle test. The locked release executable (SHA-256 d1fdbf83b25939aee3c331f90187691cb086d1e971c356e8635e24dd603c8a41) passed the 152 unchanged navigation checkpoints with matching digests for all six fixtures, plus eight recovery checks across four profiles.

In each isolated 660 by 520 WebView, use the native picker to open the 7,204-byte Logback break fixture. Locate byte 5403 and edit the draft to 307. Drop a successful close_log reply in the test bridge. FS-166 retained the reader but a host query for the old ID returned sessionExpired. With this change, the same-ID confirmation returned sessionExpired and focus moved to Open. Dropping the first request before host delivery yielded a successful confirmation. A 400 ms hold on the confirmation blocked Ctrl+O. A structured rejection retained the draft and required a manual close. The normal path used a single close.

Blocking both calls and dropping only the success plus the confirmation request both retired the reader. Held Enter did not activate the focused retry. Exclusive read/write access was still denied in the former case and already possible in the latter. A fresh Enter resolved both. After two dropped requests, explicitly opening a new session worked with either a normal reply or a lost reply recovered by FS-166. Only ID 2 was closed afterwards. In all nine new runs, Windows denied exclusive access during the initial investigation, then allowed exclusive access and a byte lock after the final close while the app was still running. Fixture digests and exclusive access were also checked after exit. No large-log performance claims.

## Expected Files

Desktop App shell, focused frontend tests and this contract.

## Risks

Unnecessary repeated actions, claiming a close succeeded while a handle is held, treating a second rejection as proof of the first outcome, revealing obsolete evidence and reopening the picker from a held key.

## Open Questions

None.

## Review Focus

Host idempotence for a captured ID, preserving confirmed failures, retry lifetime, stale UI, focus and file-action guards.

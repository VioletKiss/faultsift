# FS-202: Reconcile invalid session identities in direct open replies

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Avoid presenting the wrong file when an open command appears successful but the returned session identity cannot represent a new publication.

## Context

A replayed summary can replace the current investigation with an expired one. A missing reply value can look like picker cancellation even after the host has published. FS-201 checks the identity during recovery. Direct open success still trusts every truthy value.

## In Scope

Check the session identity of a non-null open_log result before publishing it to React. Treat a reply with an impossible identity as a transport failure and reuse the FS-166 confirmation with the registered request and predecessor. Cover first open, replacement and recovery.

## Out of Scope

Verifying every summary field, guessing IDs, tracking historical sessions, transport timeouts, host changes, new commands, rescan, progress changes, dependencies or release work.

## Dependencies

Verified FS-201 including the shared identity check. FS-166 confirmation, FS-169 retry and FS-170 release.

## Technical Constraints

Only the host knows which request published. Admit a direct summary only with a canonical positive u64 ID newer than the supplied predecessor. Preserve null for normal cancellation, ordinary structured failures and a failed registration. Extend the original one-shot confirmation path only to malformed direct identities. No automatic confirmation loop, automatic close, added polling or extra IPC on the normal path.

## Acceptance Criteria

- A missing, malformed, overflowing, repeated or older ID cannot become the active investigation or trigger evidence or close requests for that identity. Call recover_open once with the same registered request and prior ID or null.
- A valid confirmation opens only its verified session and focuses the normal heading. A confirmed negative keeps any current reader with safe feedback. A malformed confirmation retires unverified evidence. Preserve manual retry after transport loss and stale publication release.
- Normal cancellation and valid success, including a newer ID beyond safe integer precision, keep their command sequences. No duplicate picker or scan.

## Test Cases

Initial and replacement opens, invalid direct summaries, undefined, stale and repeated IDs, confirmation success, null, failed confirmation and subsequent manual recovery. Recheck existing cancellation, close and progress coverage.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo test -p faultsift-desktop --lib recovery_
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs202-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs202-recovery-1
git diff --check
```

Compare FS-201 and the candidate in isolated Windows WebViews. Use actual picker selections and replace a successful direct reply with an expired summary or undefined after Rust publishes. Verify session identity, command count, focus and original evidence. Preserve ordinary cancellation and confirm without a second open. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Ten of eleven focused cases failed on FS-201. All final checks passed, including 446 frontend tests, 95 portable navigation tests, four Rust recovery cases, the Windows build, 176 navigation checkpoints matching FS-201 and eight recovery checks across all four profiles.

At 660 × 520 use the FS-201 setup with an empty file, the 7,204-byte reader at byte 5403 and a fresh 76-byte incident. Replace the direct third result in the isolated WebView only after Rust publishes session 3. FS-201 displayed the obsolete empty file on replay of session 1. Both a repeat of session 2 and an undefined response kept the expired reader visible.

The candidate used one matching confirmation for each of these three cases and displayed only the verified new session. For a substituted u64 overflow and lost confirmation, one deliberate retry retrieved the same publication. All four and the valid control showed the exact new evidence and closed only session 3. The valid control skipped confirmation. Cancelling the actual picker also skipped confirmation, retained byte 5403 and allowed closing session 2. All nine runs retained the expected fixture digests and all 27 files allowed exclusive locking after exit. These injections exercise transport handling and do not imply the host generated invalid IDs.

## Expected Files

Desktop application shell, frontend regression tests and this contract.

## Risks

Mistaking cancellation for an invalid reply, retaining an obsolete reader, matching an earlier request or recursively confirming a bad confirmation.

## Open Questions

None.

## Review Focus

Ordering and precision, single recovery, prior session isolation, commands and focus.

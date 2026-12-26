# FS-163: Recover a registered open that never started

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Allow a deliberate retry from the same desktop window after a rejected bridge call has left the host with a registration and no worker.

## Context

If the reply to begin_open is lost after registration, or open_log fails before reaching Rust, the UI reports a communication failure and offers retry. FS-162 then rejects every further open as busy. A best-effort cleanup can fail over the same bridge. Remembering only the last failed ID loses the original registration after an intervening request also fails to arrive. Unconditional replacement would let an older registration interrupt a newer one.

## In Scope

Order existing opaque request IDs within a mounted app using one random client identifier and increasing decimal attempts. In the session lock allow only a newer attempt from the same client to replace a registration that has not started. Test both sides of that boundary and exercise retries through the real desktop adapter.

## Out of Scope

Timeouts or retries for promises that never settle, replay after a webview reload, coordinating multiple windows, undoing a result already published before a lost reply, automatic attempts, new commands, changes to the picker, analysis, permissions, dependencies or release.

## Dependencies

ADR-0008 ready session, FS-040 open and early cancellation, FS-042 sampling and publication, FS-044 recovery, FS-074 keyboard focus and FS-162 shortcut handling.

## Technical Constraints

Preserve the command signatures and 64-byte registration bound. One current client and highest accepted attempt suffice. Do not use wall clock time, a history, timers, extra IPC or file reads. Keep request ordering separate from published session IDs. The started flag and replacement decision share the session lock. Keep the active UI guard and 200 ms progress sampling.

## Acceptance Criteria

- Each new user open in the same mounted app gets a strictly increasing attempt even after rejected registration or start. Use its exact ID throughout registration, open, polling and cancel. No automatic retry or raw diagnostic exposure.
- A newer request may retire only its own client's unstarted registration. Reject invalid, duplicate and older attempts without altering a pending job. A late old registration must not displace a newer one or revive a finished attempt for that client. Stale starts, progress and cancellations cannot affect the new job.
- If start wins, the registration stays busy until finish, even after cancellation. Preserve early cancellation before start and worker publication rules. Retain the current ready document until a successful replacement. Ordinary opening, closing and the existing profile flow still work.
- Verify a dropped start, a lost registration reply and consecutive failures including a missed registration on a later attempt. Manual retry must reach the picker and publish new evidence. Compare the two individual failures to FS-162.

## Test Cases

First open and replacement, malformed or oversized IDs, ordering across decimal widths and u64 bounds, both start orders, different client while pending, repeated or stale commands, cancellation before and after start, failures around registration, retained draft and marker, successful retry and no additional reads.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs163-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs163-recovery-1
git diff --check
```

Gate selected calls in isolated Windows WebView2 sessions with a small synthetic log. Use genuine Rust registration and ordinary native picker and publication for successful retries. Check rejection text, command ordering, evidence, session IDs and cleanup. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed. Three Rust and two component regressions reproduced the previous behavior before the fix. The workspace passed 266 tests, including 73 desktop library tests. All 309 frontend tests, 62 portable navigation checks, 148 Windows navigation checks and 8 recovery checks across four profiles passed.

For a repeatable Windows comparison, use the navigation driver's 7,204-byte Logback line-break fixture and isolated WebView2. Open the first pattern, locate byte 5403 in a 660 × 520 client and type 307 without submitting. Wrap invoke after opening, forward all other calls and use Ctrl+O once per attempt. Reject the promise either after forwarding begin_open and receiving host success, or before forwarding open_log. In each case the FS-162 control reported a communication error followed by a busy error on retry. The new build kept the source node, marker, draft and focused recovery action, then reached the real picker once on retry. Selecting the same file published session 2, reset the draft and returned the exact source in a fresh reader.

Also repeated with four consecutive failures in one window. Discard a successful registration reply, drop a registration before delivery, discard the next successful reply, then drop a start before delivery. Attempts 2 through 6 used the same owner in order. Only the last reached the picker. Host polling matched that request and the only new source read followed publication. Checked fixture digests and exclusive reopening after all five runs. Kept generated inputs, local injection and reports outside version control. These probes do not measure huge-file performance.

## Expected Files

Desktop shell, Rust adapter session, their tests and this task.

## Risks

Stealing a running job, replaying an older registration, relying on acknowledgement to advance the attempt, losing early cancellation or disturbing the prior ready session.

## Open Questions

None.

## Review Focus

Atomicity and validation, bounded ordering state, independence of session IDs, current-client scope, exact request identity and reproducible transport failures.

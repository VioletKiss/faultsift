# FS-169: Retry an interrupted open confirmation without another scan

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Give a user who lost both an open reply and its confirmation a way to retrieve the actual published investigation without choosing and scanning the log again.

## Context

On FS-168, discarding two genuine successful replies retired all stale evidence but left only the alert dismissal and the picker. A probe using the same request and predecessor returned the published session again. Reopening could repeat an expensive scan. An automatic retry loop would obscure whether the operation was still active. Allow one explicit confirmation per fresh action.

## In Scope

An optional manual confirmation action on the existing uncertainty alert, using recover_open with the captured request and previous ID. Show only a verified new result. Allow releasing a previous session that was confirmed to remain registered but whose reader has already been retired.

## Out of Scope

Reconstituting an old reader, inferring release from a lost confirmation, guessing a session number, automatic retry or close, timeouts, extra scans, host or permission changes, progress interval changes, new dependencies and release work.

## Dependencies

ADR-0008, FS-044 errors, FS-074 focus, FS-095 repeat guard, FS-166 recover_open, FS-167 close recovery, FS-168 host smoke.

## Technical Constraints

Keep only one retry descriptor with the request, predecessor ID or null, and whether a close was already unresolved. Do not retain raw data, a prior file summary or reader for manual recovery. Use the existing one-shot automatic confirmation and the same publication checks on both paths. The host still checks the accepted request and freshness. A negative answer checks the previous ID only. No polling outside the existing 200 ms open sampling.

## Acceptance Criteria

- After unstructured rejection of open_log and its first confirmation, keep the dismiss action and its focus, display a safe explanation and offer 重新确认. Do not offer this action for a registration failure, structured terminal rejection, confirmed negative, missing summary ID or reuse of the predecessor ID. Dismissal or starting another open retires the old retry action.
- One deliberate retry calls only recover_open with the original arguments until a verified publication becomes available. Use the confirmation status, block concurrent file actions and shortcuts, prevent Enter repeat, hide retired evidence and ignore late polls or reads. No new registration, picker or automatic attempts. A repeated transport failure keeps the option available. A structured rejection retires it without exposing details.
- A verified publication focuses the new investigation, including the empty-file case, and loads normal pages by the new ID only. A null reply on first open explains that no file opened. A null reply with a predecessor exposes only a close action for that ID. Keep the distinct retry action if a close had previously been unresolved. Never automatically release an unidentified file, restore stale evidence or carry a retry into a successful replacement.
- Keep dismissal, explicit opening, confirmed cancellation and close recovery keyboard-accessible at compact desktop width. At 660 by 520, display the entire confirmation alert and actions after retiring a scrolled reader.

## Test Cases

First open and replacement, lost confirmations before and after delivery, unavailable or changed results, null and an earlier ready or closing ID, large decimal IDs, delayed or repeated retries, keyboard and profile changes, dismissal and new registration.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs169-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs169-recovery-2
git diff --check
```

Compare with the verified executable using the native Windows picker and bounded Logback fixtures in isolated WebViews. Check response identity, exact command counts, no rescan, negative recovery, focus and handle release. Require independent review and green Windows, Ubuntu and frontend CI for the pushed SHA.

## Local Evidence

All listed commands passed on Windows with 341 frontend tests, 78 portable checks and three targeted Rust recovery tests. The final locked release executable (SHA-256 6bcdff0be2119ef6c596879d34657676af154d40cc76174074a3be38cb5a161f) passed the same 154 navigation checkpoints and fixture hashes as FS-168 plus eight recovery checks.

Open the 7,204-byte Logback break fixture at byte 5403, edit the input to 307, then open a separate 76-byte one-event Logback log. In an isolated WebView discard the successful open and confirmation replies. On FS-168 the alert had only a dismiss button although the same request still returned session 2. In the final build the manual action retrieved that publication without a second picker or open_log. Only the new ID served the exact sample, activity, timeline and pattern queries. Also verified first open with a null predecessor, confirmation dropped before delivery, another lost confirmation followed by a fresh attempt, and a 550 ms delay blocking Ctrl+O and polling. Held Enter did not trigger confirmation. Blocking open_log before delivery and dropping the first null confirmation gave only an explicit release action for ID 1, including the separate prior close failure case. Verified exclusive file access after deliberate close while the app remained running.

An intermediate build clipped the alert title by 13 pixels after a scrolled replacement at 660 by 520. The landing page now gives the alert its own space. All seven scenarios and a resize run passed. At compact width the alert started at y=62 and its title at y=72. The alert, actions and Open button remained in view through 660 by 520, 780 by 575, 1050 by 680 and back. Verified fixture hashes and exclusive access after exit in the baseline and all eight final runs. No large-log measurements.

## Expected Files

Desktop shell, landing styles, focused frontend tests and this contract.

## Risks

Stale closure capturing a previous ready document with the same ID as an unresolved close, undisclosed file occupancy, claiming freshness from a negative result, retrying old commands on a new investigation, or revealing diagnostics.

## Open Questions

None.

## Review Focus

Identity, UI state transitions, late work, guard duration, old-session release and private diagnostics.

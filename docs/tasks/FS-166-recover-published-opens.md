# FS-166: Recover an open after losing its publication reply

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Reconcile a rejected open_log transport call with the actual desktop session before claiming that a replacement failed.

## Context

On FS-165 a real picker opened a 76-byte file and Rust published session 2. Discarding its successful reply in the isolated WebView left session 1's original evidence visible at byte 5403 with an assertion that the file had not switched. The host rejected a query for session 1 as expired. A progress sample cannot prove publication. Reopening would require a second picker and scan. Use a single request-specific command only on an ambiguous start or result.

## In Scope

A bounded adapter command recover_open(request, previousId) and the corresponding UI transition. Match the current accepted request to its publication. Check previousId before retaining an earlier session or stopping unpublished work. Exercise rejected delivery and lost replies with the real bridge. Update the FS-165 check to require a real negative confirmation on the dropped start.

## Out of Scope

Timeouts for promises that never settle, retry loops, automatic reopen or close, worker changes, response history, coordinating multiple windows, new permissions, dependencies, release or performance experiments.

## Dependencies

ADR-0008, FS-042 authoritative publication and sampling, FS-044 recovery, FS-074 focus, FS-103 stale results, FS-116 retained reader, FS-163 registration ordering, FS-164 viewport and FS-165 open recovery smoke.

## Technical Constraints

Use the session lock shared with start, cancel and finish, off the UI thread. Retain one ready document and bounded request identity only. A summary comes from the existing snapshot and cached analysis, with the same decimal ID and no second publication. No file contents, extra scan, path arguments or new platform capabilities. Preserve 200 ms sampling on normal opens. Only a non-command rejection after successful registration authorizes one reconciliation. A rejected registration cannot start a worker. Structured failures and normal opens must keep their current call sequence.

## Acceptance Criteria

- For the latest matching accepted request, return its published summary if still ready. If publication has not won, prevent a delayed start or completion from publishing, keeping started work busy until finish. Return null only when the previous ready ID (including no prior file) still matches. A stale, malformed or wrong request cannot cancel newer work or recover an unrelated result. Closing, a new accepted registration and cancellation respect the same ordering.
- On an ambiguous open_log rejection, retire progress and cancellation UI, keep the file actions guarded and explain that the result is being checked. Ignore late progress and cancellation replies. On recovery use normal successful open behavior, including new session focus and removal of the old reader. Confirmed non-publication retains the old page, selection and draft with safe communication feedback and an explicit retry path.
- If confirmation itself fails, do not claim that the previous session is current. Retire unverified evidence, report the uncertainty without host diagnostics, and allow a new explicit open. Do not close an unidentified host session or infer its identity from counters. A file may remain held until successful replacement or exit.
- Keep all prior packaged smoke checkpoints including the three injected failures. The dropped start must now send exactly one matching recover_open to Rust with the prior ID and receive null. Both registration failures still require zero follow-up commands.

## Test Cases

First open, replacement, wrong or retired ID, unstarted or running worker, cancellation before publication, successful publication, delayed or failed confirmation, failed or cancelled open, stale recovery after close or replacement, progress races, profile and keyboard focus, retained drafts and manual recovery.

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
node --check docs/acceptance/desktop/retry.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm exec prettier --check docs/acceptance/desktop/retry.cjs docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs166-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs166-recovery-1
git diff --check
```

Compare FS-165 and this build with small synthetic Logback files, the native Windows picker and isolated bridge failures. Check real publication, prior session expiry, repeated manual recovery, command identity and no duplicate scan. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed on Windows. The workspace reported 269 Rust tests (76 desktop), the frontend 326 and the portable navigation suite 71. The six targeted retry, publication and double-failure cases failed before the frontend fix. All nine targeted cases passed afterwards, including missing or repeated IDs and a structured host error. The locked release build (SHA-256 bd233e7726e51bd8ec3c6db2eb6e152bebfad06af62cd9dd9544c4fd4396a8b2) passed the same 152 navigation checkpoints as FS-165 with six matching fixture digests, plus eight recovery checks over four profiles.

In isolated Windows WebViews, use the 7,204-byte Logback break fixture at byte 5403 with draft 307. Open a 76-byte Logback file with one event through the native picker. Drop the successful open_log reply after Rust responds. FS-165 left expired session 1 visible. The new build recovered session 2 in one matching command and queried only that session for timeline, patterns, activity and exact source bytes. A delayed confirmation held for 700 ms in a 660 by 520 viewport showed the guarded state with no further polls or Ctrl+O registration. The same reply loss on first open recovered session 1. Dropping open_log before delivery instead preserved the original reader and draft after Rust returned null. Discarding the success and blocking confirmation retired the old reader and focused the uncertainty alert. Subsequent manual opens in those two cases obtained sessions 2 and 3 respectively. All five probes used the same executable. Fixture digests and exclusive file access after exit were checked across all six probes including the baseline. No large-log timing or memory measurements.

## Expected Files

Desktop Rust adapter and tests, TypeScript bridge and shell, frontend tests, desktop retry acceptance, guide and this contract.

## Risks

Returning an older summary after cancellation, late publication after a negative answer, blocking the UI on the session lock, trusting unstructured messages, exposing obsolete evidence or deleting a valid session on an uncertain result. If the previous session is unknown after a failed confirmation, a second dropped start can also yield uncertainty. A predecessor mismatch leaves the pending operation untouched.

## Open Questions

None.

## Review Focus

Linearization at publication, release of stale UI and continuations, exact identity, no extra work on common paths and genuine host confirmation in the smoke test.

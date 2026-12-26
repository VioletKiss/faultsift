# FS-170: Release a stale publication after interrupted open

- Status: Implemented
- Owner: Codex
- Related ADRs: 0003, 0008
- Roadmap stage: Desktop investigation

## Goal

Explain a failed freshness check during open confirmation and let the user close the invalid publication without another scan or a restart.

## Context

On FS-169 a published session 2 changed while the user was waiting to confirm it. Rust rejected confirmation with fileChanged. The UI retired the reader but could only report uncertainty and suggest choosing a log again or restarting. The host still held the unusable document. The predecessor ID cannot close it. A separate lookup would race a new registration and returning a stale summary would expose obsolete evidence. Attach a release-only ID to this specific rejection at the same locked check.

## In Scope

A recovery-specific error field and its desktop handling for both automatic and manual confirmation. Show an invalid file warning, retain only a decimal ID for explicit close or replacement and reuse existing close recovery controls.

## Out of Scope

Automatic close or reopen, new commands, new permissions, paths or metadata on errors, stale investigation access, core validation changes, altered progress cadence, changed normal read behavior, dependencies or release work.

## Dependencies

ADR-0003 snapshot lifetime, ADR-0008 sessions, FS-044 errors, FS-166 publication reconciliation, FS-167 close recovery and FS-169 manual confirmation.

## Technical Constraints

Keep the existing kind and message. Only a fileChanged rejection for a matching latest accepted, published and still ready session from recover_open can include closeId. Take it from that exact slot while holding the session lock. Other rejections keep the two-field shape. Success and null remain unchanged. No guessed session, path, raw diagnostics, evidence, rescan or extra IPC. Keep the ordinary 200 ms sampling behavior.

## Acceptance Criteria

- A changed or unverifiable published file fails automatic and manual confirmation without a summary. The error includes only kind, the existing safe message and a decimal closeId for that publication. A stale or malformed request, retired or closed publication, mismatched previous ready session or another command must not disclose a close ID.
- Accept the ID only on a structured fileChanged recovery rejection. Require a canonical positive decimal u64 newer than any predecessor, with no precision loss. Invalid or missing identity cannot enable close. Other error kinds cannot enable it, even if supplied with a field. Preserve transport recovery.
- Retire all obsolete results, focus 关闭失效文件, explain possible change or inability to validate without rendering diagnostics and keep the picker usable. No automatic close, retry of confirmation or evidence query. A cancelled or ordinarily rejected replacement preserves the release action. Successful selection clears it. A deliberate close uses only that ID with existing busy, repeat, ambiguous and expired handling.
- Keep the full warning and actions visible at compact width. Verify real mutation, release while the app remains open and a deliberate fresh investigation.

## Test Cases

First open and replacement, automatic or manual confirmation, malformed or stale requests, previous session mismatches, changed files, close then retry, delayed close, large decimal ID and overflow, repeated transport loss, stale and late reads, cancellation and successful replacement.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs170-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs170-recovery-1
git diff --check
```

Compare the FS-169 changed-file probe with the new Windows desktop. Append to a writable Logback fixture after native selection but before verification. Check real host errors, exact command identity, no stale UI and independent exclusive file access. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed on Windows. The workspace ran 270 Rust tests excluding nested subprocess repeats, Vitest ran 358 and the portable navigation suite ran 78. The release executable SHA-256 was `596e31a85ae801b0b23cc5a01f26d23de73480dcf822b4a281c2ccb9907823be`. All 154 real desktop navigation checks matched FS-169 with matching bytes and digests for all six synthetic inputs. All eight recovery checks passed across the four profiles. Two exclusive open and byte lock cycles per navigation file passed on both builds.

Additional local WebView2 probes at 660 x 520 used native selection of a 76-byte Logback file with an append handle already open. Discard the real successful open response, append six bytes, flush and close the writer before allowing automatic confirmation. For manual confirmation instead discard the successful first confirmation too, then append before selecting 重新确认. With the FS-169 binary the manual case returned a two-field fileChanged failure, focused 关闭提示 and left the file occupied (Windows sharing violation 32).

On the new executable five paths passed. First open gave closeId 1. Replacing a reader positioned at byte 5403 gave closeId 2 for automatic confirmation, manual confirmation, lost first close response and direct replacement. Each rejection had exactly the three expected fields. No reader or evidence requests survived into the warning. Focus and hit testing reached the visible close action and repeated Enter did nothing. While the app remained open, exclusive access failed before close and succeeded immediately after explicit release, including a lost close reply followed by a two-field sessionExpired response. Direct replacement sent no close. Every fresh selection showed the exact 82 bytes under a newer session and the final close released the file. Both fixture hashes and all twelve post-exit exclusive locks were checked across the six runs. Generated probes, captures and logs stayed under ignored target directories. No large-file benchmark was repeated.

## Expected Files

Tauri session, command and tests, TypeScript bridge, desktop shell and focused frontend tests, and this contract.

## Risks

Enabling close for the wrong session, conflating inability to verify with proven mutation, stale evidence, diagnostics leakage, precision loss and inadvertently changing unrelated response shapes.

## Open Questions

None.

## Review Focus

Identity under lock, error isolation and wire compatibility, bounded state, explicit release and UI guards.

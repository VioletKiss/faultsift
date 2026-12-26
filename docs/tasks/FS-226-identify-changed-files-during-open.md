# FS-226: Identify changed files during open

- Status: Implemented
- Owner: Codex
- Related ADRs: 0003, 0008
- Roadmap stage: Desktop investigation

## Goal

Make clear which file failed validation when a user opens another log and can still see the previous investigation.

## Context

A missing candidate currently produces 原日志已移走或删除 under 打开日志失败，未切换文件. This can point the user at the retained log. A generic change message can also be unclear when the old reader independently becomes stale. The adapter knows when a worker result or the final freshness check concerns a pending selection. Qualify those notices before publication without inferring the file from a translated string or an optional progress sample.

## In Scope

Desktop adapter messages for a stale, missing or unverifiable candidate. Cover worker errors and the last validation in session finish. Check the unchanged behavior of queries against a published log.

## Out of Scope

Changes to core validation, Windows sharing flags, Tauri permissions, the IPC shape, React, scan limits, file identity, polling, automatic reopening or release work.

## Dependencies

Verified FS-225, ADR-0003 snapshot lifecycle, ADR-0008 desktop publication, FS-044 recovery and FS-171 ambiguous opens.

## Technical Constraints

Keep the existing typed error channel. Use bounded text without a path, basename, internal reason, OS message, log content or new session identifier. Avoid new reads, checks, allocations proportional to the file, extra scan passes or changes to the 200 ms interval. Respect cancellation before reporting a candidate error.

## Acceptance Criteria

- During the first open or a replacement, a missing candidate names 本次选择的日志 and explains that it was moved or deleted. An unverifiable candidate mentions permissions without claiming a confirmed change. Other stale candidate failures identify the selected log and advise reopening.
- Both worker and final validation failures keep exactly kind fileChanged and the message. A rejected replacement preserves the same ready session. No claim about its freshness, implicit retry or exposure of old evidence after a real invalidation.
- Published file queries and confirmation keep their existing messages and release behavior. Other open errors and cancellation precedence stay intact.

## Test Cases

Structured worker errors, actual changes between build and publication, first and replacement open, cancelled and failed candidates, published read and recovery. Verify visible feedback and retained evidence through the Windows picker.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs226-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs226-recovery-1
git diff --check
```

Compare FS-225 and the candidate on Windows using small synthetic inputs. While a nonempty replacement is scanning, move the generated candidate within its private test directory. Verify the error, actions, lack of automatic reads and a successful explicit read from the retained log. Inspect input hashes and exclusive access after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed with 281 Rust tests, 503 frontend tests and 107 portable navigation tests. The worker and last-validation tests failed against FS-225 and passed on this change. The Windows executable with SHA-256 `B37014B055A70A107A98967FE80FE6D1D42E3B6F7C80544F3EE3055289B03D15` matched all 193 previous navigation observations and seven fixture hashes. Eight recovery checks across four profiles passed.

For each Windows build, open the 38,543-byte navigation fixture and mark byte 5403. Use Ctrl+O and select 262,144 copies of the 116-byte Spring Modern recovery record with logger Logger and message retained session. Keep an append handle open before selection to exercise an actively written file. An idle file was protected against rename by the stable Windows handle. After observing positive, incomplete progress, rename the 30,408,704-byte fixture at 660 × 520 and 1280 × 768. In a separate compact run append nine bytes instead.

The earlier responses referred to 原日志 or 日志文件. The new notices identified 本次选择的日志, with the expected missing or changed guidance. All six runs showed the complete error and actions, focused dismissal and retained the reader, scroll, marker and pattern. There was no automatic query. Tab and Enter returned to the reader, where a single explicit byte lookup found 26000 in session 1. All twelve input digests matched the expected original or appended bytes. Exclusive opens and byte locks succeeded after exit. The permission case was tested in Rust. These are functional checks on synthetic data.

## Expected Files

- apps/desktop/src-tauri/src/error.rs
- apps/desktop/src-tauri/src/session.rs
- apps/desktop/src-tauri/src/tests.rs
- This task spec

## Risks

Incorrect attribution when both files change, a loss of the specific remediation, exposing raw diagnostics or reclassifying a published stale document.

## Open Questions

None.

## Review Focus

Worker and validation boundaries, the serialized message and kind, unchanged session and cancellation handling, native visibility and evidence.

# FS-044: Recover from desktop investigation errors

- Status: Implemented
- Owner: Codex
- Roadmap stage: M6 follow-up
- Related ADRs: 0003, 0008

## Goal

Help users recover from a failed open or page read without losing a valid investigation or confusing invalidated evidence with current data.

## Context

The desktop surfaces raw error strings. Failed panel reads lose their pager, and stale snapshots can leave other panels showing obsolete evidence. Matching translated strings cannot reliably distinguish a temporary read failure from a permanently invalid snapshot.

## In Scope

Classify desktop command failures at the adapter boundary. Give actionable Chinese feedback, allow explicit retries of failed page reads and offer a clear path back to the native picker when the current investigation expires. Distinguish an empty file from an error.

## Out of Scope

Performance experiments, changes to the 200 ms progress interval, additional scans, file watching, automatic reopening, new analysis features, plugins, permissions and release packaging.

## Dependencies

FS-040 ready sessions, FS-041 positioned reads and FS-042 progress and cancellation.

## Technical Constraints

Desktop errors carry a stable kind and bounded, human-readable message. Keep domain code independent of Tauri and React. Only the picker supplies paths. Preserve explicit snapshot validation, request identity, result budgets and bounded pages.

## Acceptance Criteria

- Explain common open failures including missing files, denied access, changed files and capacity limits without forwarding system diagnostics or raw paths. Cancelled and failed replacements retain the prior valid selection. Allow dismissing the error and trying another file.
- A temporary timeline, pattern or source failure offers a manual retry of only the failed request with the same session, scope, page and sample. Prevent automatic retry loops and ignore obsolete responses.
- A current read reporting a changed file or expired session retires all displayed evidence for that investigation. Allow closing or choosing a file through the picker. No implicit full scan. Never transfer an obsolete error into the next session.
- Keep close, open and cancellation controls coherent during pending work. Empty files give a clear, non-error explanation. Recovery actions support keyboard use and the 660 px desktop layout.

## Test Cases

Open and replacement errors, transient and repeated page failures, changing filters during retry, stale and expired sessions, cancellation, empty input and narrow Windows desktop interaction.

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
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Exercise the Windows release build through the native picker using small synthetic files. Verify empty input, mutation of a writable fixture, recovery and a fresh evidence read. Require independent review and Windows, Ubuntu and frontend CI on the exact pushed commit.

### Local evidence

Workspace tests, formatting, Clippy, Tauri compilation, frontend checks and the Windows release build passed. After fixing the timing of keyboard focus on error dismissal, all 14 frontend tests passed on ten consecutive runs. The final release executable had SHA-256 `9a558448131d6f53d69c816dc8207c9ea1655c76df81fba52547f12540f50d65`.

The following sequence passed with the native Windows picker and a 660 × 520 WebView2 viewport. No horizontal overflow was observed. Use separate disposable files and the Spring Boot Modern profile.

1. Trigger Ctrl+O and select a zero-byte file. Check the empty state with no error.
2. Use the recovery button to select a copy of the RC sentinel while holding an append handle open. Once patterns appear, lock the first byte from another process using `FileStream.Lock(0, 1)`. Select the pattern and check that only the source panel offers a retry. Unlock the byte and retry to read the original text.
3. Scroll down to the source. Use Ctrl+O to attempt to replace the file with 16,385 copies of the sentinel record using distinct logger names padded to 40 columns. Check that the capacity message comes into view with the previous selection and source intact. Dismiss the message and check that focus returns to Open.
4. Append a line to the first copy, flush and close the writer, then select a time bucket. Confirm that a change warning replaces all counts, patterns and source text.
5. Select the original 116-byte sentinel through the recovery button. Check the highlighted source and close the file to return to the initial screen.

The [FS-042 progress check](FS-042-open-progress.md#windows-reproduction) on the closed 4 GiB fixture passed before and after the focus fix. Both runs matched the oracle for buckets, patterns and first/last evidence, then read the previous sentinel after cancelling a replacement.

| Build | Open | Visible increases | Sampled host working set peak during open | Displayed bytes at cancellation | Click to recovery |
|---|---:|---:|---:|---:|---:|
| Before focus fix | 12.651 s | 59 | 72.67 MiB | 1,219,100,672 | 3.9 ms |
| Final | 4.129 s | 18 | 72.97 MiB | 1,122,369,536 | 4.1 ms |

Cache state and system load were uncontrolled. These functional checks cannot establish a performance improvement or isolate the cost of progress reporting.

## Expected Files

Desktop Rust adapter, React views, styles, tests, roadmap and this task record.

## Risks

Validation detects changes only when queried. A failed replacement must not invalidate the ready session. Delayed reads and closing can race with a subsequent open.

## Open Questions

None.

## Review Focus

Check error classification, recovery actions, stale evidence, selection and session isolation and preservation of existing progress and cancellation behavior.

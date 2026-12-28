# FS-270: Verify source boundary recovery on Windows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the two latest evidence safeguards reproducible in the regular Windows desktop acceptance run, including correct selection after a retry.

## Context

FS-268 and FS-269 used separate local probes. The fourth navigation fixture already has an annotated multi-byte Logger character just before X, damage at the end of the adjusted first page, and a second page beginning with U+061C. Reuse the active session after the special preview jumps. This avoids another fixture, picker interaction or simulated file read.

## In Scope

Add two Windows observations with portable negative checks for the response changes and command history. Update the expected count and guide.

## Out of Scope

Application or IPC changes, new dependencies, fixture changes, real user logs, system-wide input, new file opens, release work and large-file runs.

## Dependencies

FS-148 and FS-186 preview checks, FS-242 source recovery, FS-268 and verified FS-269.

## Technical Constraints

Observe only the isolated application. Match the session from the actual preview actions. Alter one matching fulfilled response per case, preserving the real arguments, receiver, options, errors, cleanup and unmodified retry. Bound command history and avoid persisting log content. Use existing keyboard helpers and wait for explicit states.

## Acceptance Criteria

- On an absolute jump to 8176, move the Logger end inside U+202E. Require local rejection and manual retry of the same byte. After restoring the exact page, select X and confirm [8179, 8180) and byte 58 with no new read.
- On advancing to the page beginning at 8191, report a split CRLF despite the leading D8. Require page rejection and manual retry. Verify the real continuation notice, navigation state and local evidence at 8191.
- Keep the minute, selected pattern and first sample throughout. Do not show unconfirmed evidence during failure. Check focus on error and recovery, exact command order, bytes, markers and highlights.
- Run twice on FS-269 with identical 209 checkpoints and the original 207 in order. Require FS-267 and FS-268 to fail at their respective new checks.

## Test Cases

Matched and wrong requests, malformed replies, host rejection, delayed resolution after cleanup, extra or missing calls, incorrect offsets, altered evidence, keyboard selection and retry.

## Verification

```text
node --check docs/acceptance/desktop/edges.cjs
node --check docs/acceptance/desktop/preview.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/edges.cjs docs/acceptance/desktop/preview.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/run_navigation.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs270-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs270-nav-2
```

Expect failure for each negative control. Confirm the completed checkpoints and reason.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs268/baseline/faultsift-desktop.exe target/fs270-before-268
node docs/acceptance/desktop/run_navigation.cjs target/fs269/baseline/faultsift-desktop.exe target/fs270-before-269
```

Verify executable identities, input hashes and exclusive access after exit. Require independent review and exact-commit CI.

## Local Evidence

All five syntax checks, 127 portable tests, both formatting commands and the diff check passed. The Windows navigation runs each launched once. Both runs on FS-269 (7500e55bd240251c91494109ddff9c2214c7163e0fef1bffd18977a773dfafd3) passed the same 209 checks. Removing only the new records at positions 164 and 165 (addresses 8179 and 8191) reproduced the entire prior FS-269 sequence from target/fs269-nav-1.

FS-267 (9edfd1b1666d0ed7069811d27a82fd1b72c2083b783b07f6ddc8437c41bacf3b) stopped after the same first 163 records at the split Logger assertion. FS-268 (2c32ab01e22e34af417c6a1bce372475202b85151714ecb9dac637aed7d99547) passed that check and stopped after 164 at the false CRLF assertion. Both processes returned 1 as expected. Recomputed executable identities and all 40 fixture hashes and sizes across the five reports matched. Each input could be opened and locked exclusively after exit.

## Expected Files

Desktop acceptance edges, preview and navigation scripts, portable tests, runner, README and this task.

## Risks

Targeting another session, a false positive from unrelated read failure, accepting an automatic retry or altering the evidence across repeated reads.

## Open Questions

None.

## Review Focus

Fault isolation, cleanup, payload and focus checks, intact original observations and specific failure of both earlier executables.

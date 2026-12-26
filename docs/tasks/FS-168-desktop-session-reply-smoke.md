# FS-168: Exercise lost desktop session replies with the Windows host

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch a desktop that keeps displaying an expired investigation after a successful open or close reply is lost.

## Context

FS-166 and FS-167 have component tests and local fault injection evidence. The existing navigation smoke exercises a dropped start where the host returns null. That path cannot establish that an already published replacement and an already released file are reconciled. Extend the same isolated run with a real picker and two discarded replies. A different bounded fixture makes a stale reader detectable even if the title changes.

## In Scope

A Windows navigation scenario following the FS-165 unmodified retry. Drop a successful replacement reply, verify its recovered evidence, then drop the first successful close reply. Add portable checks for the invocation guard and update the guide.

## Out of Scope

Product changes, additional fixtures, new dependencies, permissions, changes to CI, retries of failed tests, release work and large inputs.

## Dependencies

ADR-0008, FS-098 isolated replacement hook, FS-165 native retry, FS-166 publication confirmation and FS-167 close confirmation.

## Technical Constraints

Use the existing CLI, isolated WebView and six fixtures. Forward real commands with their original arguments and receiver. Discard only the two successful replies. Never generate a success, an expiry or a replacement summary. Fail on unexpected commands or host failures. Keep bounded state and restore the hook on every path. Do not include request identifiers, evidence or file contents in run.json.

## Acceptance Criteria

- Keep the 152 earlier checkpoints intact. Switch from the break fixture to the class fixture in the native picker. Confirm a single matching registration, open and recovery, allowing real progress sampling while opening. Compare the same host publication including decimal ID and distinguish the preceding ID.
- Require a fresh focused file heading, removal of the old reader, genuine timeline, pattern, activity and original page requests for the new session, and the exact first page and first highlighted event. Reject stale evidence and missing or duplicate commands.
- Close via the keyboard. After the first host success, require exactly one confirmation for the same ID and a genuine sessionExpired rejection. Require the focused landing Open button with no reader or residual errors. Restore the original bridge and fail on incomplete transitions.
- Cover rejected, malformed, duplicate, late, mismatched and missing calls in portable tests. Compare two complete Windows runs with the prior report and use FS-166 as a negative control. Verify fixture and executable hashes and post-exit release.

## Test Cases

Successful and rejected registration, pending picker progress, host errors and cancellation, publication mismatch, wrong IDs, concurrent reads, duplicate close, unexpected confirmation, genuine expiry, frozen namespaces, incomplete sequences and cleanup on failure.

## Verification

```text
node --check docs/acceptance/desktop/session.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/session.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs168-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs168-nav-4
```

Run the negative control separately. Require a nonzero exit on lost close after 153 identical checks.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs167/baseline/faultsift-desktop.exe target/fs168-before-167
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All three syntax checks, 78 portable tests, both formatting checks and the diff check passed. Two Windows runs against the FS-167 executable (SHA-256 d1fdbf83b25939aee3c331f90187691cb086d1e971c356e8635e24dd603c8a41) produced 154 identical checkpoints. The first 152 matched the preceding report. Both runs replaced the 7,204-byte break fixture with the 17,031-byte class fixture, recovered the host summary and verified the first 8,192 bytes and 5,677-byte sample in the reader. Both confirmed release from the host's expiry response.

The FS-166 control (SHA-256 bd233e7726e51bd8ec3c6db2eb6e152bebfad06af62cd9dd9544c4fd4396a8b2) exited 1 with "unconfirmed close" after the same first 153 checks. Verified executable hashes and the six input digests across the baseline, both runs and the negative control. Each of the 24 files passed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop navigation, a session reply helper, portable tests, desktop guide and this task.

## Risks

An injection that masks a real host error, a leaked hook, stale evidence with a new label, brittle read ordering and accepting a simulated expiry.

## Open Questions

None.

## Review Focus

Host provenance, fault timing, genuine reads and close result, deterministic negative control, bounded state and restoration.

# FS-201: Validate the identity of a recovered desktop session

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Avoid showing an obsolete or impossible investigation after the reply to an open operation was lost.

## Context

The host issues positive checked u64 session IDs in increasing order. FS-170 already verifies this for a close-only ID returned on a stale publication. A successful recover_open reply currently needs only a different positive-looking string, so an older ID or a value above u64 can pass confirmation.

## In Scope

Share the recovery identity check between a returned summary and a confirmed stale publication. Apply to automatic and deliberate manual confirmation. Test malformed, old and boundary IDs.

## Out of Scope

Changing normal open_log success or failure handling, host publication, command formats, independent validation of all summary fields, new retries, scans, permissions, dependencies, timing or release work.

## Dependencies

Verified FS-200, FS-166 publication recovery, FS-169 manual confirmation and FS-170 stale release.

## Technical Constraints

Keep the host authoritative for request ownership and freshness. A session ID is a canonical positive decimal u64 string. Require strict numeric advancement over the supplied predecessor, including a retired one. Do not assume consecutive IDs, use floating point or retain a historical counter. Keep null as confirmed non-publication.

## Acceptance Criteria

- Reject older or repeated session IDs, zero, malformed strings, wrong types and overflow. Require the same validation on automatic and manual confirmation and the same numeric rule for a fileChanged closeId.
- For a resolved but invalid confirmation, retire unverified evidence. Focus the existing uncertainty alert and allow another explicit open. No display of the returned filename, extra commands, automatic retry, manual reconfirmation option or close for that reply.
- Preserve verified success, including a gap, a value beyond 2^53 and u64 maximum. Preserve cancellation, negative confirmation, lost transport retries and explicit stale release. No extra host requests or progress changes.

## Test Cases

Automatic and manual recovery, a lower ID that sorts after its predecessor as text, overlong digits and u64 overflow, boundary successes, an empty log, prior evidence and a fresh explicit replacement.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs201-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs201-recovery-1
git diff --check
```

In an isolated Windows WebView, discard a genuine successful open_log reply and substitute an expired summary or an out-of-range ID after the matching recovery command. Compare with the baseline. Check no obsolete evidence is shown, absence of unwanted requests and the ability to open another file. Include unmodified successful recovery as a control. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Five targeted cases failed before the change. The final checks passed, including 435 frontend tests, 95 portable navigation tests and four Rust recovery tests. Windows matched the prior 176 navigation checkpoints and passed eight recovery checks and all four profiles.

At 660 × 520 the native picker opened an empty log as session 1 and a 7,204-byte Logback log as session 2. After positioning at byte 5403, open a 76-byte log and discard its successful reply. Rust confirmed session 3. In the isolated bridge replace that confirmation with the earlier empty summary, or drop one confirmation and return the empty summary with ID 18446744073709551616 on manual confirmation. Both substitutions reproduced a false empty-file screen with a close action on FS-200. These replies were injected after real host confirmation.

The updated build focused the visible uncertainty alert in both cases and exposed no file, retry or close action. No evidence requests followed the invalid reply. A fresh explicit selection read the exact 76 bytes under ID 4 and closed only ID 4. The unmodified confirmation control restored ID 3 without a new open, read the exact evidence and closed ID 3. All five runs retained the fixture digests and all 15 inputs allowed exclusive locking after exit.

## Expected Files

Desktop API identity helper, React shell, frontend tests and this task record.

## Risks

Lexicographic comparison, precision loss, inadvertently enabling a close for the wrong ID, confusing null with a malformed success or reviving a retired reader. An unknown publication may retain a file handle until replacement or exit.

## Open Questions

None.

## Review Focus

Strict bounded parsing, positive u64 ordering, request identity, old-session isolation, negative recovery and preserved focus.

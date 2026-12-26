# FS-173: Check desktop session isolation while host replies are pending

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make the Windows desktop navigation run detect a still-readable or interactive prior investigation during replacement confirmation or close.

## Context

FS-171 and FS-172 fixed two real window races. The existing FS-168 smoke loses replies and checks the final sessions, but can skip the intermediate render entirely. Component tests cannot exercise native inertness or visual hit testing. Pause delivery at the existing bridge after Rust answers to make each intermediate state observable without using fixed delays or another picker.

## In Scope

Extend the isolated lost-reply scenario, portable driver tests and desktop guide. Verify open confirmation, explicit close and its one same-ID repeat. Compare two positive runs and two older executables.

## Out of Scope

Application changes, new fixtures, additional scan or file query, released scripts, new permissions, packages, CI changes, release work or large-file tests.

## Dependencies

ADR-0008, existing frozen bridge restoration, FS-168 real session reply checks and FS-171/172 suspended investigations.

## Technical Constraints

Keep the same six bounded synthetic inputs and the same IPC sequence. Hold at most one response. Do not fabricate host success, a summary or expiry. Prevent a protocol failure from being hidden by a late reply. Always restore the original bridge on exit, including failed checks. Keep file contents, request IDs, generated artifacts and credentials out of the report and repository.

## Acceptance Criteria

- Retain all 154 named checkpoints in order and add exactly three. Hold a verified matching recover_open summary before delivery, the first real close success before discarding the reply and the second actual sessionExpired before propagating it. Forward all calls with original receiver and arguments. Do not accept early or wrong releases or extra commands.
- At each hold require the same mounted evidence, hidden and inert workbench, guarded file controls, specific focused visible status outside it and no accessible old reader. Test hit testing and native focus refusal at the retained source. Prove the status remains visible when scrolled there. Do not move the pause into the application or replace the existing final evidence and close checks.
- Cover success, failure, incomplete restoration and ordering in portable tests. Run two positive Windows checks on FS-172. FS-170 must fail during open confirmation and FS-171 during close. Check exact common prefixes, all fixture and executable digests, and exclusive file access after exit.

## Test Cases

Normal host replies and loss, suspension before delivery, duplicate and unexpected commands, pending restoration, valid expiry, false expiry, missing or visible old view, unguarded input or incorrect status, earlier desktop controls and final cleanup.

## Verification

```text
node --check docs/acceptance/desktop/session.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/session.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs173-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs173-nav-4
```

Expect a nonzero exit on each negative control, after 152 and 154 checkpoints respectively.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs171/baseline/faultsift-desktop.exe target/fs173-before-170-2
node docs/acceptance/desktop/run_navigation.cjs target/fs172/baseline/faultsift-desktop.exe target/fs173-before-171-2
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Both syntax checks, both formatting checks, 84 portable tests and diff validation passed. The two positive Windows runs used the FS-172 executable (SHA-256 `5217f5fe0393f2a8c4476cf3370d03c577327043ef4cca798e40fb77143109b5`). Both produced the same 157 checks. Removing only session paused open, close and repeat reproduced all 154 entries in the baseline report in order. The new entries include no session IDs or evidence.

Initial review reproduced a false pass for an invisible phase label in a visible status banner. The updated driver waits for the precise open confirmation text and verifies both the banner and its main label before and after scrolling. A compact WebView2 probe using the exported check accepted the visible text, rejected opacity zero, offscreen translation and a label excluded from pointer hit testing in turn, then accepted the restored label. A portable test also checks a covered label.

The FS-170 control (`596e31a85ae801b0b23cc5a01f26d23de73480dcf822b4a281c2ccb9907823be`) exited 1 after the matching 152 checks. It showed the open status but the reader remained visible and focusable. The FS-171 control (`3262cbca1ba29a65358623095ad8e2a8de86c88a6feb07b0e59b9583232cf41d`) exited 1 after the matching 154 checks at the absent close status. Verified executable and six input digests across all five reports. Two post-exit exclusive open and byte lock cycles succeeded for each input, 60 in total. No application changes, additional fixtures or large-log runs.

## Expected Files

Desktop acceptance session helper, portable navigation tests, desktop guide and this task.

## Risks

Race-dependent passes, releasing a fabricated outcome, inconsistent hooks after failure, counting a hidden but still interactive reader as paused, or dropping existing coverage.

## Open Questions

None.

## Review Focus

Host provenance, bounded pending state and teardown, phase ordering, meaningful visibility and input checks, negative controls and unchanged prior evidence.

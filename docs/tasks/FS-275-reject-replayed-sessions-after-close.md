# FS-275: Reject replayed desktop sessions after close

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent a reply from reviving an already closed or retired investigation, including a stale empty-file screen.

## Context

The host increments its checked sequence at publication and does not reset it when it clears the ready slot. FS-201 and FS-202 compare with the supplied predecessor. After a close or unresolved confirmation React may have no predecessor. An old empty summary then passes validation without any list reads to reveal the mismatch.

## In Scope

Keep one verified ID for the mounted shell. Apply the existing ordering checks to direct success, automatic and manual confirmation and a stale publication's close-only ID. Cover closure and retirement.

## Out of Scope

Persisting history, detecting an unseen higher but substituted ID, host and IPC changes, automatic close, new scans, progress changes, dependencies and releases.

## Dependencies

Verified FS-274, FS-166 and FS-169 open confirmation, FS-167 close recovery, FS-170 stale release, FS-201 and FS-202 identity checks, FS-251 summary validation.

## Technical Constraints

Use canonical positive u64 decimals and exact numeric comparison. Keep no old summary, file name or evidence for ordering. Only a fully validated summary or verified close-only publication advances the bound. The recovery command still receives the actual predecessor ID or null. Keep normal request counts and 200 ms sampling.

## Acceptance Criteria

- After close or retirement, reject any direct summary at or below the most recent verified ID. Confirm once with the same request and the actual predecessor. Only the verified new result may drive navigation or close.
- Reject a replay on automatic or manual confirmation, including a stale closeId. Show the existing uncertainty alert with no stale evidence or close action. A fresh selection must still work.
- Include a verified close-only publication in ordering even after explicit release. Invalid replies cannot poison later valid recovery. Preserve cancellation, negative confirmation, nonconsecutive IDs, values above JS safe integer precision and existing keyboard behavior.

## Test Cases

Replay after closing an empty log, after retiring a reader, after a stale publication, dropped replies, manual confirmation, malformed higher IDs, exact adjacent u64 IDs, cancellation and clean recovery.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs275-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs275-recovery-1
git diff --check
```

On Windows open and close an empty file, then open a nonempty Logback log. In an isolated WebView replay the actual earlier summary after host publication on direct and confirmed paths. Compare FS-274 and candidate for session, confirmation arguments, evidence requests, focused controls and explicit close or fresh selection. Include a normal control. Verify file identities and post-exit exclusive access. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All eight focused cases failed on FS-274 and passed after the change. All listed checks passed with 688 frontend tests, 132 portable navigation tests and four Rust recovery cases. The Windows release build matched all 212 navigation observations on FS-274 and passed the eight recovery checks across four profiles. Both sets of eight navigation files retained their hashes and allowed exclusive locking after exit.

At 660 × 520 in Windows WebView2, open and close an empty Logback file with ID 1, then open a 76-byte Logback incident. Only after Rust published ID 2, replay the empty summary on the direct result, on confirmation after dropping the direct result, or on manual confirmation after dropping both results. In a fourth case substitute a fileChanged error with closeId 1 at confirmation. These simulate bridge faults. FS-274 (61f1c83c) showed the obsolete empty file three times and a stale release action once.

FS-275 (85d8237e) recovered the real ID 2 with one confirmation for the direct replay. Each confirmation used the same request and null predecessor after close. The three invalid confirmations focused the uncertainty alert with no evidence or close request. A new selection opened ID 3 in each case. A valid control opened ID 2 without confirmation. All five read the exact 76 bytes and closed only the verified new ID after the initial close. All 18 inputs across nine runs passed size, digest and exclusive lock checks. No large-file run.

## Expected Files

Desktop App, App interaction tests and this task record.

## Risks

Using the ordering bound as a recovery argument, losing the bound on close, advancing it on unverified results or retaining log data across close. A publication that cannot be confirmed may keep a host handle until replacement or exit.

## Open Questions

None.

## Review Focus

Separation of request predecessor and ID ordering, validation before acceptance, no stale release actions and unchanged normal commands.

# FS-194: Distinguish literal preview time cues from first-sample notices

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a log field containing the words of a preview time notice distinguishable from the actual notice in the accessible name of a pattern button.

## Context

FS-174 flags a global representative from another minute or with no valid time. FS-187 separates logger and message. Flattening the name still joins a real notice to the message. For equal scoped counts, the same words at the end of a different message can then yield the very same button name.

## In Scope

Disambiguate the two preview time phrases as literal text when they occur in logger or message previews. Use the existing nonvisual suffix after the occurrence count to identify the field, phrase and number of literal occurrences. Cover both whole-file and filtered results.

## Out of Scope

Changing preview data, time or pattern identity, visible fields, source bytes, highlighting, filenames, command shapes, dependencies, permissions, release work or providing unique pronunciations for arbitrary Unicode.

## Dependencies

Verified FS-193. Maintain the FS-174 time semantics and the FS-184 and FS-187 accessibility cues.

## Technical Constraints

Use only existing bounded raw preview fields on the visible page. The selected minute and firstMinute remain the sole basis for a time notice. Do not interpret a message as time data, count generated labels as literals or access the original file to build a name. No new focus stops, event handling or measurements.

## Acceptance Criteria

- For identical logger and counts, distinguish a real other-minute notice from an in-minute message containing its full text. Do the same for an untimed notice.
- Handle repeated literals, both phrases together, occurrences in either field, combined real and literal cues and existing special character or logger boundary labels. Preserve the existing names without these literals.
- Keep visual previews, authentic time and axis, global and scoped counts, layout, Tab stops, keyboard selection and evidence intact. No new requests.

## Test Cases

Real and imitated earlier local or UTC minutes, invalid first timestamps, matching timestamps, repeated and combined phrases including the literal field boundary, global and scoped lists, ordinary rows and sample selection.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs194-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs194-recovery-1
git diff --check
```

Compare FS-193 with the candidate using a small synthetic Logback input in Windows WebView2 at 660 × 520 and 691 × 520. Check actual accessibility names, visual row geometry, selected original bytes and request counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

After formatting, all listed local commands passed. The four focused frontend cases had failed on the old implementation. The final build passed 400 frontend tests and 94 portable tests. Windows matched 170 previous navigation checkpoints and passed eight recovery checks across four profiles.

At 660 × 520 and 691 × 520 a synthetic 1,698-byte Logback file produced nine pattern buttons. On FS-193 only six names were distinct after selecting 00:17. One pair had a 00:03 preview notice versus a literal copy in an in-minute message. Two other pairs imitated the untimed preview notice, including a repeated literal. The updated build exposed nine distinct names in both global and filtered lists, including a combined logger boundary and a special character. The probe measured the WebView2 accessibility tree. Speech output was outside its scope.

Each size retained the same visible fields, time notices, row dimensions, Tab stops and 44 observed commands after setup. All 18 keyboard selections per window matched the first-sample bytes, highlighted fields and focused row. The four inputs retained their hashes and allowed exclusive locking after exit.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Counting the application's own hint, omitting repeated imitations, confusing the message and logger, altering the pressed row or introducing unnecessary announcements.

## Open Questions

None.

## Review Focus

Name collisions in the real accessibility tree, evidence provenance, ordinary rows, layout and bounded usage.

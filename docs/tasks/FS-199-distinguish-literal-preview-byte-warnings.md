# FS-199: Distinguish literal preview byte warnings

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Help keyboard and screen reader users tell an actual invalid UTF-8 preview warning from a log that contains a copy of the warning.

## Context

The pattern button combines the first-sample fields, genuine warnings and counts in one accessible name. With identical counts a single invalid byte and a valid UTF-8 message containing the replacement character and an exact copy of its warning can produce identical names.

## In Scope

Follow FS-194 and identify literal occurrences of the shared “首个无效字节” cue in the accessible suffix after the counts. Identify the preview field and the number of occurrences, including when a real warning is also present.

## Out of Scope

Changing decoding, grouping, warning offsets, visible text, original evidence, navigation, dependencies, release packaging or guaranteeing unique speech for arbitrary Unicode.

## Dependencies

Verified FS-198 desktop. Preserve the existing preview field and time cues and first-sample invalid-byte actions.

## Technical Constraints

Inspect only the existing bounded logger and message fields on the rendered page. Avoid extra IPC, scans, DOM measurements or focus targets. Only adapter coordinates may trigger a warning or a byte action. Keep exact decimal byte offsets.

## Acceptance Criteria

- Distinguish an invalid message byte from a literal imitation in the global and selected-minute lists. Cover a logger warning imitated by a message too.
- Count literal occurrences separately in logger and message. Combine with existing boundary, control and time notices. Never count the generated warning. Preserve names when the cue is absent from both fields.
- Keep the visible rows and counts, selection, original highlights, keyboard access and real byte actions unchanged.

## Test Cases

Real invalid bytes in either field, literal U+FFFD, imitated warnings, repeated occurrences, mixed literal and actual notices, an ordinary record and a large byte offset.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs199-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs199-recovery-1
git diff --check
```

Use the Windows picker at 660 × 520 and 691 × 520 with a small Logback fixture. Begin with a single FF byte as message at offset 43 and a valid message copying the replacement character and warning. Include a malformed logger and a valid imitation. Compare WebView2 accessibility names before and after in both scopes, visible geometry, keyboard selection, first-sample evidence and command traffic. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All three focused tests failed against the previous implementation and passed after the change. All listed checks passed, including 422 frontend tests and 95 portable navigation tests. The Windows release reproduced the same 176 navigation checkpoints as FS-198 and passed eight recovery checks and all four profile checks.

For both window sizes the same 670-byte fixture produced eight patterns in each scope. WebView2 exposed five distinct button names on FS-198 and eight with this change. The matched pairs involved an invalid message, an invalid logger and a message containing both a literal cue and an invalid byte. Each run checked 16 keyboard selections and their highlights, plus eight real jumps to FF at offsets 43, 197, 393 and 619 across both scopes. Literal-only warnings had no jump action. The visible fields, row dimensions, Tab stops and 39 observed commands after setup matched the baseline. All four inputs retained their hashes and allowed exclusive locking after exit. The check inspected the accessibility tree without measuring speech output.

## Expected Files

Pattern preview presentation, focused frontend tests and this task record.

## Risks

Treating an application-generated warning as literal, reporting the wrong field, shifting byte offsets or generating a false warning for ordinary text.

## Open Questions

None.

## Review Focus

Real accessibility names, source of each cue, field order, exact bytes, bounded work and unchanged keyboard behavior.

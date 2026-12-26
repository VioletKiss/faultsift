# FS-218: Separate exception hints from literal messages in accessible pattern names

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Tell which part of a pattern announcement comes from observed Java exception evidence when a message ends in a class name.

## Context

On FS-217, Logback ERROR messages "charge failed IllegalStateException" and "charge failed" followed by a real java.lang.IllegalStateException stack produce identical Windows accessibility names at equal counts. The same happens with a deepest cause and with a literal copy of the shared-cause and wrapper hints. Twelve different groups produced nine names both globally and in the selected minute. The adapter already distinguishes these records.

## In Scope

Mark the beginning of the exception hint using the existing nonvisual row convention. Identify literal occurrences of that cue in either preview in the trusted suffix after counts. Keep headers and exception evidence distinct even when previews quote the cue.

## Out of Scope

New visible badges, guessing exception classes from messages, changing the parser, aggregation, IPC, file access, class shortening, choice of wrapper, raw evidence, preview lengths, dependencies or releases. No promise of unique pronunciation for arbitrary content.

## Dependencies

Verified FS-217, FS-105 and FS-106 exception hints, FS-152 origins, FS-187 field boundary and FS-213 mixed annotations.

## Technical Constraints

Only inspect the existing bounded logger and message on each displayed row. Use actual exception metadata to introduce the hint, including partial evidence. Preserve existing visible text and counts. No global comparison, additional reads, DOM measurement, extra focus targets or duplicated preview formatting.

## Acceptance Criteria

- Distinguish a literal class ending from an actual primary, deepest cause or shared-cause hint in both global and minute lists. Keep partial and qualified names and the existing role labels. Give no indication of actual exception evidence for plain messages.
- Count the literal cue by field after the occurrence count, including repetitions, a quoted cue followed by a real hint and coexistence with earlier cues. No count for generated text. Preserve ordinary names with neither exception nor literal cue.
- Preserve row dimensions, tab order, counts, keyboard selection, source highlights and command sequence.

## Test Cases

Direct exceptions, wraps, shared causes, literal hint text with and without the new cue, partial status without class, repeated cue occurrences in both fields, mixed annotations, ordinary messages, scoped counts and original evidence.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs218-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs218-recovery-1
git diff --check
```

Compare Windows accessibility trees and visible controls at compact and split widths using bounded Logback samples. Verify selected rows and original first samples, command counts, input hashes and exclusive access. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All five focused checks failed against FS-217 and passed after the change. All listed commands passed with 491 frontend tests, 103 portable checks, the locked release build, 187 unchanged Windows navigation records and eight recovery checks.

Two paired Windows runs used a 1,615-byte Logback fixture with twelve groups in one minute. Compare a logged class suffix with an actual stack, a wrapped timeout, two different wrappers sharing that timeout, copies of the hints with and without the new boundary, repeated cue text in both fields and a plain message. At 660 × 520 and 691 × 520 the WebView2 accessibility tree had nine different names for twelve buttons in both scopes before the change and twelve in both scopes afterwards. The comparison checked the complete names, row dimensions, visible fields and tab order.

All 48 candidate keyboard selections matched the original highlighted event, logger, message, available exception classes and evidence actions. Each run preserved the same 59 commands after the initial selection. All four inputs retained their digests and permitted exclusive locking after exit. Speech synthesis was outside this check.

## Expected Files

Desktop investigation row, focused tests and this task.

## Risks

Mistaking log text for a detected stack, counting a generated label, suppressing partial or class information, adding duplicate readings or affecting the compact layout.

## Open Questions

None.

## Review Focus

Boundaries in flattened accessible names, separate original field counts, actual metadata, keyboard use and unchanged evidence.

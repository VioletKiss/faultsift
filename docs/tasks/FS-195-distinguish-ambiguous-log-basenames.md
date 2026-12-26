# FS-195: Distinguish ambiguous log basenames during open and recovery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep evidence identifiable when basenames differ by spaces or invisible characters that a webview can collapse or hide.

## Context

FS-086 and FS-097 make direction controls visible on ready, recovery and pending screens. The webview still collapses repeated ASCII spaces, and a zero-width space can disappear. FS-182 and FS-184 confined whitespace and character notation to preview fields. This task extends that presentation deliberately to the existing display basename.

## In Scope

Share the preview's notation for repeated or edge spaces, tabs, C0/C1 controls, soft hyphen, zero-width space, word joiner and U+FEFF. Use it for the ready heading, recovery basename, progress name and complete progress tooltip. Identify literal labels and keep direction codes distinct. Update the earlier raw filename assertion to require the new exact annotated output. Keep the independent preview coverage.

## Out of Scope

Changing actual paths, filenames on disk, the picker, permissions, title bar, basename decoding, logs, parser, commands, timing or formatting of evidence. No Unicode normalization, arbitrary homoglyph detection, large-log runs or release work.

## Dependencies

Verified FS-194. Preserve FS-042 sampling, FS-074 focus, FS-086 direction display, FS-097 pending identity, and the FS-182 and FS-184 marker conventions.

## Technical Constraints

Use the existing basename only. Share the field formatting rules across surfaces. Keep pending identity request-local and do no repeated name formatting on later progress samples. No new state, extra poll, reads or changes to paths or sample content. Keep normal multilingual names, single interior word spaces, emoji joins, shaping controls and ordinary literal U+ labels intact.

## Acceptance Criteria

- Distinguish a single interior space from repeated or edge spaces and an invisible special character from its absence. Include counts for runs and visible code points for the supported hidden characters. Escape original opening brackets in annotated text. A filename literally imitating a badge must be distinguishable from an annotated name.
- Retain direction warnings and codes when whitespace or other annotations coexist. Preserve ordinary names and all existing preview presentation and byte-coordinate behavior.
- Show the same whitespace and special markers in the pending label and tooltip, ready heading and recovery states. Keep the previous evidence distinct until successful replacement. Cancel, failure and close must not leave a pending name on the next session.
- Preserve accessible labels, heading and cancel focus, original evidence, sampling and bounded layout in compact windows.

## Test Cases

Space runs and edges, tabs, actual and literal notation, direction controls, mixed hidden characters, emoji and ordinary multilingual filenames. Exercise progress, cancellation, publication, replacement, empty and expired recovery, long names and closing.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs195-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs195-recovery-2
git diff --check
```

Compare isolated Windows builds with small synthetic files at 660 × 520 and 691 × 650. Inspect rendered names and the WebView2 accessibility tree, focus, recovery, layout and original evidence. Use controlled progress for short files. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Before the change, 15 of 19 focused frontend cases failed and four controls passed. Independent review identified two pairs of overlapping direction labels. All four new cases failed before the correction. Afterward all commands above passed with 416 frontend tests and 94 portable acceptance tests. The release build retained all 170 FS-194 navigation checks and passed eight recovery checks across the four formats.

In each native window size the old single-space and double-space headings had identical rendered and accessible names. A third heading differed only by U+200B. After removing that invisible character the old names collapsed to one value. The new names remained distinct in both rendered text and the WebView2 accessibility tree. Ten real picker inputs per run included a literal marker, mixed long direction and whitespace annotations, a 108-byte synthetic event and empty recovery. Heading focus, width, original evidence, picker cancellation and close passed. A controlled replacement supplied its name on the first sample only. Its title and label agreed, Cancel retained focus and the original sample survived cancellation. The old build gave two distinct names the same progress tooltip and two others the same accessible heading. With real direction controls bracketed and original ASCII opening brackets doubled only in such names, both pairs were distinguishable. All 40 synthetic files passed digest and post-exit exclusive access checks. These are local display and accessibility-tree checks, without speech or large-log timing measurements.

## Expected Files

- apps/desktop/src/direction.ts
- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

An apparent filename collision, attributing a pending name to a retained document, breaking an ordinary multilingual basename, a clipped long heading or accidental changes to the preview and selection behavior.

## Open Questions

None.

## Review Focus

Exact source identity and scope, escaping of literal markers, consistent display across the lifecycle, bounded work and absence of additional requests.

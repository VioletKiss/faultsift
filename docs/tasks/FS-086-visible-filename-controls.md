# FS-086: Show direction controls in the current log name

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Make the name of the current evidence file recognizable when it contains invisible direction marks, including after a failed replacement or a session error.

## Context

The dashboard heading and recovery card display the ready session's basename directly. Direction controls can affect the order of adjacent characters in a displayed name. The first-sample preview already has a visible notation for these characters. Reuse that presentation without interpreting or changing the file path.

## In Scope

Apply visible direction control labels to the ready file heading and the basename on empty, changed or expired session screens. Preserve ordinary names and keyboard recovery.

## Out of Scope

Changing the native picker, file selection, OS paths, filename decoding, snapshot validation, category of failure, permissions, title bar, log contents or dependencies.

## Dependencies

Continue verified FS-085. Preserve FS-044 recovery and FS-074 open, close and cancellation focus behavior.

## Technical Constraints

Use the existing basename from the current session only. Reuse the direction label presentation. No extra IPC, reads, path disclosure, string normalization, new focus targets or global controls.

## Acceptance Criteria

- When present, show a filename-specific cue and a visible U+ code for each Bidi_Control. The displayed name and accessible heading or status must contain no raw controls. Keep ordinary multilingual text and literal labels intact.
- Preserve the current name and selected evidence during cancelled or unsuccessful replacement. On successful replacement show only the new name and retain normal heading focus. Clear the old name on close.
- Retain the same identity in empty, changed and expired views. Keep recovery actions available. Support long basenames and adjacent controls at narrow sizes without horizontal overflow.

## Test Cases

Ordinary and controlled names, literal labels, mixed text and multiple controls, long names, cancellation, failed and successful replacement, empty file, expired or changed session and close.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs086-nav-1
git diff --check
```

Use isolated synthetic .log files with the Windows picker in 660 × 520 and 691 × 650 windows. Check actual headings, repeated selection, empty recovery and compact layout. Confirm that the same controls are present in the real filenames and absent in displayed names. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The previous executable exposed four raw controls in the displayed name and accessibility tree for a 109-character log name and the empty-file screen. The fixed executable passed six checks per window, including cancelling replacement with evidence open, switching to a literal label, reopening and closing. It also passed 37 standard navigation and 33 preview regression checks. All 104 frontend tests and 15 driver tests passed.

## Expected Files

Desktop investigation, optional styling, frontend tests and this record.

## Risks

Confusing an inserted marker with literal text, exposing the previous name during recovery, or mislabelling the document after replacement.

## Open Questions

None.

## Review Focus

Consistency across session states, visible labels and accessibility, filename-only presentation, keyboard focus and isolation from data access.

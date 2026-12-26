# FS-191: Compare formats after opening a file with no recognized headers

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0008
- Roadmap stage: Desktop investigation

## Goal

Let the user compare the format for a future open with an exact example without closing an unrecognized file.

## Context

The FS-070 hint recommends checking the format and reopening. The FS-190 examples disappear on successful open. A nonempty fallback-only file has no pattern sample, so users cannot rely on the pattern reader in this state. Keep the neutral hint and offer the same manual comparison used before opening a file.

## In Scope

Reuse the landing example in the existing no-headers hint. Label the example for the next open even when the current format and selection agree. Leave recognized documents and recovery screens uncluttered.

## Out of Scope

Automatic detection, raw file previews, reading a new range, parsing or scanning on selection, changes to disclosure availability on the landing screen, new commands, dependencies and release work.

## Dependencies

Verified FS-190 and the FS-070 authoritative document summary. Preserve the FS-074 and FS-095 keyboard behavior.

## Technical Constraints

Use the current selector to populate the static example. Keep it separate from live announcements, actual evidence and errors. Trust the backend noHeaders flag. Use the existing session lifetime and native disclosure semantics.

## Acceptance Criteria

- Only the normal nonempty no-headers view adds a collapsed example under the note. Empty, retired, malformed but recognized, INFO-only and partially recognized files do not show it.
- Opening the disclosure and changing any of the four formats require no commands. The expanded example follows the next selection with exact spaces. The current profile and results stay intact, including when the choice returns to the current profile.
- Ctrl+O from the summary uses the selected format. Cancellation restores focus and the expanded state. Failed replacement keeps the original document and choice usable. Successful replacement starts with a fresh disclosure if still applicable, otherwise removes the help.
- Support pointer and keyboard use. Preserve normal landing, compact layout and existing error recovery without introducing horizontal scrolling.

## Test Cases

Change all four options with the disclosure open, cancel and fail a replacement, successfully replace with another unrecognized result and with a matching file. Verify recognized, expired and empty controls. Check request counts, focus and whitespace.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs191-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs191-recovery-1
git diff --check
```

Use small synthetic inputs in WebView2. Compare the previous and candidate builds at 660 × 520 and a wide size. Open with an incompatible profile, then choose the matching profile and reopen to verify the original bytes. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed. Two focused frontend cases initially failed on FS-190. The final build passed 396 frontend tests and 94 portable tests. Windows matched all 170 previous navigation checkpoints and passed eight recovery checks across four profiles.

At 660 × 520 and 1160 × 800 both builds opened a synthetic 51-byte Logback line with Spring Boot Modern, Spring Boot Classic and finally Logback through the native picker. The first two produced one fallback and no patterns. Logback produced one WARN at 10:15 and one pattern with byte-exact text and hex. The old builds lacked an example in the no-headers view. All four final runs preserved fixture hashes and allowed exclusive file access on exit.

The candidate passed 16 checkpoints per size including all four choices, keyboard and pointer toggles with zero new commands, and retained state after injected cancellation and failure. The example reset on successful unrecognized replacement, disappeared for the recognized result and was collapsed on the landing screen after closing. The layout checks included visible controls, wrapped text and no horizontal overflow, accounting for the reserved scrollbar gutter.

## Expected Files

- apps/desktop/src/App.tsx
- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Mistaking a pending choice for an active analysis, accidentally retaining an expanded example across sessions, or hiding the cancellation target after layout changes.

## Open Questions

None.

## Review Focus

Profile provenance, conditional presentation, bounded work, replacement lifecycle, compact layout and real picker recovery.

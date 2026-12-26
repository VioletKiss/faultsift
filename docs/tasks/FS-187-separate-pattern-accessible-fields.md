# FS-187: Separate logger and message in accessible pattern names

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Convey the boundary between the two pattern preview fields when assistive technology flattens the row into a single button name.

## Context

A Logback logger can contain spaces. With equal frequencies, logger abc and message x foo produce the same accessible name as logger abc x and message foo. A logger ending in a literal badge can also imitate real message whitespace or direction controls. The FS-184 suffix identifies actual special characters but two real loggers can have equal special counts and different boundaries.

## In Scope

Add a short, nonvisual message preview cue between fields in global and scoped pattern buttons. If the logger preview contains the cue itself, state how many occurrences came from that field in the existing trusted suffix after the occurrence count.

## Out of Scope

Changing visual annotations, field rendering, original evidence, filenames, parsing, preview limits, grouping, permissions, dependencies or byte addressing. No claim that arbitrary truncated evidence or every Unicode string has a unique pronunciation.

## Dependencies

Verified FS-186. Preserve FS-182 and FS-184 preview notation and the existing first-sample, exception, invalid byte and truncation cues.

## Technical Constraints

Use the bounded first-sample previews already in the current page. Keep the real occurrence count and all existing hints accessible. Preserve keyboard behavior and the original focus order. Avoid DOM measurement, duplicating the displayed fields or maintaining a second version of the preview formatter.

## Acceptance Criteria

- A row states the message boundary after its logger and before the message, including for empty, marked or literal text. Distinguish identical flattened names caused by moving words, whitespace badges, direction warnings or an empty placeholder between fields.
- Distinguish a literal cue in the logger from a field transition even if the message also contains the cue, the logger repeats it, or both rows have equal special-character counts. Count only literal occurrences in the available logger preview.
- Keep the global and minute counts, first-sample origins and special character suffixes. No additional tab stops, clipping, changes to visible fields, reads or altered evidence selection.

## Test Cases

Use ordinary loggers, repeated words, actual and literal marker text, identical special counts, multiple boundary phrases, an empty message and scoped results whose representative comes from another minute. Verify row names, layout and keyboard selection against the original sample.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs187-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs187-recovery-1
git diff --check
```

Compare the FS-186 and updated Windows builds with a small synthetic Logback file at 660 × 520 and 691 × 520. Inspect WebView2 accessibility names, visible text, row bounds, keyboard selection, source highlights and request sequences. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed. The new focused case first failed on FS-186. The updated build passed 393 frontend tests and 94 portable tests. Windows preserved all 170 navigation records and passed eight recovery checks across four profiles.

A 2,482-byte Logback input repeated 20 groups at 00:03 and 00:17. Both the global and 00:17 lists exposed 12 distinct WebView2 button names before the change and 20 after it, at both window sizes. The fixture included two loggers with equal special counts, literal badges and three ways to distribute two copies of 消息预览 across the fields. The latter rows differed by zero, one or two literal cues in the logger. The measurement covers the accessibility tree. Speech output was outside this check.

At each size the two builds matched on visible logger, message and count text, row dimensions, overflow and tab stops. All 40 keyboard selections per window matched the original first sample, highlighted fields, focus and selected row. The 99 observed requests after setup matched in order. All four probe inputs retained their hashes and permitted exclusive locking after exit.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

A raw logger can include the cue as ordinary text. A visually hidden annotation placed incorrectly can reflow the list or disappear from the accessible name.

## Open Questions

None.

## Review Focus

Real field boundaries, resistance to literal imitations, unchanged evidence and scope, and bounded work on the displayed page.

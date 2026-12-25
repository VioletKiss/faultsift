# FS-085: Make direction controls visible in pattern previews

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Recognize direction controls in the representative message before following a pattern to the original page.

## Context

The reader can now locate the first control in an evidence page. The compact row and expanded preview still render controls as part of the message. A control can change the visual order of numbers or punctuation, and an ellipsis can hide its location. A warning from the currently selected page cannot describe a first-sample preview while the user views the last sample.

## In Scope

Use visible, isolated code point labels for Bidi_Control characters already present in bounded logger and message previews. Give an early cue on clipped rows and explain the notation in the expanded preview. Keep the existing links to original message bytes. Logback and Log4j2 accept variable loggers, which share the accessible name of the row with the message. Treat these fields independently, including the logger in the reader heading.

## Out of Scope

Rewriting log data or original text, changing identity or grouping, detecting beyond the preview, new byte locations inferred from lossy preview strings, background queries, changing the 96-byte logger or 192-byte message caps or dependencies.

## Dependencies

Continue FS-084. Preserve FS-069 representative message links, truncation semantics, FS-077 scoped navigation, FS-084 source notices and the existing keyboard and double-click behavior.

## Technical Constraints

Only inspect the decoded preview already supplied with the current page (at most 20 rows) or selected group. Use the Unicode Bidi_Control property. Keep ordinary multilingual text and literal labels unchanged. Avoid raw control characters in the rendered preview, accessible name, explanation and source code. Never change the underlying message data, text view or bytes.

## Acceptance Criteria

- Mark affected rows before the clipped text. Clearly show each direction control as a distinct uppercase U+ label with at least four hexadecimal digits, including repeated controls. Explain the notation in the selected first-sample preview. Distinguish real controls from literal text. Preserve native text direction for ordinary content.
- Mark the logger and message separately. Verify the accessible row name for a logger-only control and for both fields together. Preserve the selected logger in the original log.
- Keep truncation and empty message behavior, exact byte ranges, source highlights, jump targets and sample selection. Only mark controls actually in the preview. Do not infer offsets from preview character indices.
- Avoid horizontal overflow, additional requests or new focus targets. Keep labels usable with keyboard and pointer navigation. Discard stale previews when selection changes.

## Test Cases

All 12 control characters, repeated and adjacent controls, literal code labels, Arabic and Hebrew, an escaped code, invalid byte replacement text, clipping and truncation, long runs, different samples or groups, and source navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs085-nav-1
git diff --check
```

Exercise the release build at 660 × 520 and 691 × 650 with small real input files including a clipped row, literal code text, multilingual content and controls. Check retained raw evidence and source links. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

Also check the variable logger cases using Logback and Log4j2 fixtures.

Review identified unmarked controls in variable logger names. The original Logback case reproduced raw controls in the WebView2 accessible button name, visible row and reader heading. After the fix all four logger/message combinations passed in both Logback and Log4j2. The 20,432-byte message fixture passed 25 checks per window including 64 consecutive markers, a split at the preview cap, truncation and cross-page source jumps. All 101 frontend tests, 15 driver tests and 37 standard Windows checks passed.

## Expected Files

Desktop preview presentation, styles, frontend tests and this task record.

## Risks

Misrepresenting literal text as metadata, extending the warning beyond the available preview, layout overflow, confusing global previews with the current sample and deriving source coordinates from replaced text.

## Open Questions

None.

## Review Focus

Visible distinction, isolation, clipping, semantics for first and last samples, bounded rendering and preservation of the raw reader.

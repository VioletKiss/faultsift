# FS-139: Distinguish truncated representative messages in pattern rows

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Tell apart failure patterns whose bounded message previews look identical, before opening their original evidence.

## Context

Pattern identity uses the whole normalized message. The desktop limits the representative message preview to 192 bytes, retreats to a valid character boundary when necessary and appends an ellipsis if truncated. Two different suffixes can disappear, or a real ellipsis can look like this marker. The reader already identifies truncated messages and their exact byte ranges. The pattern row currently gives a byte origin only for a truncated logger.

## In Scope

Label a truncated message preview in the pattern list, including the start byte of that field in the first global sample. Keep the link to the correct evidence in global and scoped results.

## Out of Scope

Changes to parsing, grouping, samples, the reader, byte limits or IPC. No new navigation, full message reads, additional dependencies, large-file runs or releases.

## Dependencies

Verified FS-138 desktop chain. Reuse FS-069 message coordinates, FS-085 direction annotations, FS-104 logger origins and the current pattern page.

## Technical Constraints

Use messageRange.truncated and the exact decimal start, never the rendered suffix, display width, sample start or a JavaScript numeric conversion. No checks against other pages or extra requests. Keep the current list window, keyboard and pointer behavior.

## Acceptance Criteria

- Distinct long messages with equal returned previews expose their different message origins visibly and in each button's accessible name. State that it is the first sample's message preview. Preserve every digit of large offsets.
- A literal ellipsis within the limit, an absent range, empty content and CSS clipping alone must not receive this label.
- Preserve logger origins, exception and direction cues, counts and selection. Scoped rows still refer to global first samples, even outside the selected minute. On selection, verify the existing reader's first message range and source bytes.
- Check compact and two-column windows for full origin text, focus and no horizontal overflow. Preserve the existing desktop navigation checks.

## Test Cases

Same logger, common prefix, a multibyte character crossing the cap, different suffixes, an equal literal ellipsis, a repeated group, an offset beyond Number.MAX_SAFE_INTEGER, two truncated fields, global and minute filters and keyboard activation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs139-nav-2
git diff --check
```

Compare the preceding and current Windows builds with a small synthetic log. Derive byte starts from the fixture and check rendered text, accessible names, row geometry, selected evidence and request counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed. Both new cases failed on FS-138 before the label was added. The final build passed 254 frontend tests, 46 portable driver tests, 124 Windows checkpoints and a separate 155-state resize run with all 80 focused resize results visible.

A 1,468-byte Spring fixture produced three identical previews. Two messages shared 189 bytes before a four-byte character and different suffixes. The third ended in a real ellipsis. On FS-138 the first two buttons also shared an accessible name. At 660×520 and 691×520 all eight truncated cases now showed the correct label visually and in the accessibility tree. Both literal cases remained unlabeled. Filtering to 00:17 kept the first 00:03 sample origins 99 and 393. Eight keyboard and two mouse selections matched the full message and evidence bytes. Both builds issued the same 28 calls after opening.

A separate layout check substituted displayed count pairs and offsets on a Logback row with both fields truncated. The largest pair (9,007,199,254,740,993 and 18,446,744,073,709,551,615) left the message origin zero pixels wide at 691 and 840 px during development. Counts now move below the preview when needed. All 12 checks at widths 660, 691, 840 and 1050 kept both origins and every digit inside the row without horizontal overflow. Each count fit on one line. The large numbers tested layout only.

## Expected Files

Pattern rows and their styles, frontend tests and this task.

## Risks

Attributing a representative to the selected minute, rounding offsets, confusing an actual ellipsis with a truncated field, hiding a label in the narrow result column and selecting a different group.

## Open Questions

None.

## Review Focus

Correct byte source, accessibility, wrapping, selection and bounded reads.

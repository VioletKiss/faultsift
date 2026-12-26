# FS-189: Walk through a desktop investigation with the keyboard

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Give readers of the development branch a short Chinese walkthrough from a local Logback example to a byte they can verify and back to the selected minute.

## Context

The root overview describes opening a file, selecting a pattern and inspecting its samples. Several shortcuts depend on the current focus. The same chord in a list and in original text performs different actions. A minute count and its global representative can describe different times.

## In Scope

A concise Chinese guide linked from the root README. Include a copyable four-line synthetic input, expected minute and pattern counts, context-dependent keys, exact byte interpretation, scope and focus recovery, plus a keyboard-only alternative to selecting text.

## Out of Scope

Changing application behavior or tests, publishing, revising the v0.1.0 release instructions or claiming that a development shortcut ships in those downloads. No new dependency or real logs.

## Dependencies

Verified FS-188 and its Windows executable. Follow the current desktop's bounded sample contract and existing keyboard behavior.

## Technical Constraints

Use exact UI labels and actions. Distinguish focus from selection, scoped occurrences from global samples and a byte offset from a character index. Keep synthetic data local. Avoid instructions that require access to a test harness to try the example.

## Acceptance Criteria

- The root link leads to a guide explicitly scoped to a development build. A reader can create the sample offline and see the stated counts with Logback.
- Describe a path from the minute input through the current pattern page and reader, with correct shortcut context, a way to inspect bytes without a mouse and a return route. State the conditions for the two different Ctrl+Enter actions, arrow keys, Esc and scope reset.
- Verify the exact example with the Windows build, including the first and last original messages, a byte range and keyboard navigation. Keep the released version and user-visible UI unchanged.

## Test Cases

Exact and absent minutes, a repeated normalized identifier, a representative from another minute, text selection and a direct decimal byte location, return to the selected row and the difference between retaining and clearing evidence.

## Verification

```text
pnpm exec prettier --check docs/desktop-keyboard.md
pnpm --filter @faultsift/desktop test src/App.test.tsx -t "minute|pattern|selection|Escape"
node --test docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs189-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs189-recovery-1
git diff --check
```

Check Markdown links, extract the example and verify its byte positions. Replay the documented steps with LF and CRLF on the already verified FS-188 release build at compact and wider sizes. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed. The focused filter ran 105 frontend tests. The 94 portable tests, 170 Windows navigation checkpoints and eight recovery checks passed. The seven driver inputs and all navigation records matched FS-188. The README and guide have 11 local links, all of which resolved.

Extracted the first code block, using UTF-8 without a BOM and a final newline. The LF file was 299 bytes and the CRLF file was 303 bytes. The native picker harness used its temporary fixture name. Each file passed 30 checks at both 660 × 520 and 1280 × 768. Direct lookup and choosing the next minute from 10:10 both reached 10:17. The minute contained one WARN and two ERROR events. The payment group showed 2 / 3. Its first and last samples contained orderId=17 and orderId=19.

The decimal jump landed at 54 and a right-left step returned there. After a real mouse drag, Ctrl+Enter on LF and the mode button on CRLF both selected [54, 66). All twelve bytes matched the second code block. The return path retained the range when returning to the global list. Clearing the scope with the selected minute or the reset button removed the evidence. All four input hashes and post-exit exclusive locks passed.

## Expected Files

- README.md
- docs/desktop-keyboard.md
- This task spec

## Risks

Mistaking a release download for the current development build, applying a shortcut to the wrong component, assuming a visible date always belongs to the chosen minute or depending on the line ending for an offset.

## Open Questions

None.

## Review Focus

Instructions verified against actual labels and focus targets, repeatable sample and byte positions, scope recovery and release clarity.

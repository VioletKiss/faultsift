# FS-111: Return to the selected pattern from the keyboard in the reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Return to the selected pattern without traversing the intervening reader controls or scrolling back to the header.

## Context

FS-065 provides Ctrl+Enter to reach the reader heading and a button for returning. A reader showing several annotations, warnings and a byte selection can put many focus stops between the original content and the return button. A local Escape action can reuse the existing return destination without changing selection or keeping history.

## In Scope

Keyboard return within the evidence panel, discoverability on the existing return button, focus and retention tests.

## Out of Scope

Window or document shortcuts, new Tab stops, changing activation of other rows, persisting reading positions across pattern changes, modifying file operations or dependencies.

## Dependencies

FS-063 list traversal, FS-065 direct reader entry, FS-077 scope transfer, FS-089 result recovery, FS-109 selection range and FS-110 navigation smoke.

## Technical Constraints

Use the same current selected-row ref and fallback as the existing button. No new reads, listeners outside the panel, storage, delayed focus or automatic activation. Preserve native editing and selection, including copying text and hex.

## Acceptance Criteria

- On a plain fresh Escape from the focused original, reader heading or reader button, focus and reveal the selected pattern within its list and the window. Use the patterns heading if the selected row is unavailable. Activating the existing return button still works. Advertise the shortcut visually and accessibly.
- Ignore composition, modified or repeated keys, prevented events, editable fields, nonempty native selections and keys outside the reader. Keep Escape in the byte and sample segment inputs local to those fields. Do not change Ctrl+Enter, arrow navigation or Tab order.
- Returning and re-entering the same pattern keep the page, sample, current scope, display mode, confirmed marker and selection range, and original scroll. No additional calls or pattern activation. Loading and retry must not prevent returning or redirect focus on a late reply.
- Changing patterns or sessions uses only the current return destination. Controls and destination remain usable at compact widths.

## Test Cases

Text, a hex selection, editable drafts, selection for copy, a row scrolled out of view, a pending source read and retry, missing pattern page, repeat and modifier keys, different pattern and replacement.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs111-nav-1
git diff --check
```

Exercise Windows WebView2 with a small synthetic multi-pattern log and real keys. Compare previous and updated builds at compact and two-column widths. Verify focus, visibility, selection and retained evidence without extra calls. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- The three focused tests failed before the implementation and passed after it. Formatting, lint, typecheck, all 162 frontend tests, both builds, 32 driver tests and the diff check passed. The packaged Windows smoke retained all 89 checks.
- On a 28,133-byte synthetic log with nine patterns, FS-110 reproduced the missing return at 660×520 and 691×650. Each updated WebView2 run passed 39 checks with 35 trusted keys. Returning revealed the selected row, kept the last sample, second segment, scroll and [25302, 25315) range, and added no reads.
- Each updated run also held two source replies, replaced the first with a temporary failure and released the real retry. Returning while pending or on the retry button kept focus on the pattern when the replies arrived.
- The first CI run on 707242d passed both Rust jobs and failed an existing focus assertion after the changed-file heading mounted. The recovery test now waits for the actual focus handoff after layout. Both the original and revised assertions passed 90 local cases each. With the recovery handoff disabled in an isolated test transform, both changed and expired cases failed as expected. The full local suite, 10 acceptance replay tests and all three Windows runs passed again using fresh output directories ending in -2.

## Expected Files

Desktop investigation, tests, styles as needed and this task.

## Risks

Stealing Escape from editing, moving focus during a native selection, scrolling the wrong list and late results recapturing focus.

## Open Questions

None.

## Review Focus

Event ownership, current refs, native handling, delayed reads, exact retained state and compact placement.

# FS-190: Compare the selected log format with a working example

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0008
- Roadmap stage: Desktop investigation

## Goal

Help a user select a supported log layout before investing in an analysis by showing an exact synthetic line for the selected profile on the landing screen.

## Context

The FS-189 walkthrough needs two spaces after WARN for the Logback profile. The selector currently displays framework names alone. FS-010 freezes specific byte layouts including timestamp punctuation, level alignment, bracket fields and logger padding. FS-070 keeps the active and future formats distinct once a file is open.

## In Scope

A keyboard-accessible disclosure on the landing card, collapsed by default. Show the selected profile name, one valid synthetic WARN line with its exact spaces and a short distinguishing explanation. Update the example as the user changes the format. Test all four lines in the desktop.

## Out of Scope

Guessing a format, reading or sampling a file, accepting new formats, changing parsing or opening behavior, showing help in the investigation toolbar, clipboard actions, dependencies and release work.

## Dependencies

Verified FS-189. Preserve FS-070 active format, FS-074 focus restoration and FS-095 repeated activation safeguards.

## Technical Constraints

Use static illustrative text only. Retain the existing select and launch controls, Ctrl+O, focus and cancellation. Do not expose an example as loaded evidence. No requests to display examples. Respect the existing landing layout and keep space sequences intact when wrapping.

## Acceptance Criteria

- The landing disclosure can be opened and closed by keyboard and pointer. It uses the selected profile, survives selector changes and stays out of the loaded document. A new landing after closing starts collapsed with the selected profile.
- Each example is a single valid WARN line. Compare the two Spring layouts and their 40-byte ASCII logger columns, and the comma versus dot in the two thread-first layouts. Explain the relevant level spacing. Avoid implying automatic detection or compatibility with arbitrary custom configurations.
- Toggling and changing the selection make no requests. Opening uses the selected value. Cancellation or failure retains the choice and usable controls. Preserve keyboard focus and visibility including an open started from the disclosure.
- At minimum window size the examples wrap without horizontal clipping. The file controls and error recovery remain accessible.

## Test Cases

All four profile values, required doubled spaces, repeated changes while expanded, normal collapse, cancelled picker, failed open and successful open followed by close. Compare the parsed counts and original evidence of each line with the displayed example.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs190-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs190-recovery-1
git diff --check
```

Use the Windows WebView2 build with small synthetic files only. Inspect landing and recovery at 660 × 520 and a wider size. Feed the displayed text to each matching profile, verify exact first-sample bytes, time and counts, then close. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 395 frontend tests and 94 portable tests. The three focused tests originally failed on FS-189. Windows matched all 170 prior navigation checks and passed eight recovery checks across four profiles.

The FS-189 build parsed all four synthetic WARN inputs at 660 × 520. The new build repeated each at 660 × 520 and 1160 × 800. Each input was the corresponding displayed line plus LF (107, 94, 51 and 51 bytes in selector order). All yielded one logical event, one WARN at 10:15 and one matching pattern. The Modern sample used UTC, the other three used log-local time. The highlighted text and hex matched each file.

Eight new WebView2 runs checked keyboard expansion, four-way selection changes and pointer toggles without any commands. A collapsed native disclosure can still report layout boxes. The probes verified actual visibility, hit testing and rendered text. They injected cancelled and failed open replies to check Ctrl+O from the summary, focus restoration, retained format, error visibility and dismissal. Successful opens used the real picker and backend. Closing returned to a collapsed example for the chosen profile. Both sizes fit the examples without horizontal overflow. All twelve fixture hashes and exclusive post-exit locks passed.

## Expected Files

- apps/desktop/src/App.tsx
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Whitespace collapsing in HTML, placeholder text that cannot be parsed, controls drifting during disclosure changes, hiding a failure, or an example leaking into the current investigation.

## Open Questions

None.

## Review Focus

Frozen layouts and real parse evidence, scope of the selected format, keyboard and recovery states, compact wrapping and request boundaries.

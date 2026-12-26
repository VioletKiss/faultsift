# FS-145: Keep direction warnings and field names visible beside pattern counts

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Read the complete direction-control warning and the start of the affected field before selecting a frequently occurring pattern.

## Context

FS-144 protected rows with two exception hints. In a 691×520 window with one exception or none, large count pairs still left too little space for the logger warning and hid even a three-character name. The accessible name remained intact.

## In Scope

Reserve space on rows containing direction warnings. Verify both fields, repeated events, scoped counts, accessible names, activation and compact layout.

## Out of Scope

Changing control detection, adding diagnostics, removing the single-line ellipsis for long text, changing file reading, IPC, grouping or count formatting, adding dependencies, release work and large-file runs.

## Dependencies

FS-085 direction annotations, FS-139 count wrapping and verified FS-144.

## Technical Constraints

Use existing CSS wrapping and labels. Keep normal rows, file labels, the source reader and existing per-page bounds unchanged. Do not measure text in the app or issue extra queries.

## Acceptance Criteria

- At 660, 691, 840 and 1050 pixels wide, keep both field warnings and the short Pay and err previews with their U+202E codes visible, including 12,487 / 169,812 and 123,456 / 123,457 in minute scope.
- Keep entire formatted counts and keyboard focus visible. Move counts below the previews when necessary. Avoid horizontal overflow and keep the row within the result window.
- Preserve keyboard movement, a single Tab stop, accessible names without raw controls, original evidence and the number of page requests. Retain existing exception and encoding notices.

## Test Cases

Logger and message controls in isolation and together, a single exception and none, ordinary neighbors, real repeated events in two minutes, large decimal display values and long previews.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs145-nav-1
git diff --check
```

Reproduce the loss of the warning or its following text in the prior Windows build, then compare rendered geometry and screenshots on the same fixtures. Check extreme layout values separately. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed on Windows, including 262 frontend tests, 49 portable checks and 129 desktop navigation checks. The frontend test verifies scoped names, focusability and no extra source page. The following Windows comparisons verify rendered layout.

- Repeated Logback events with two ordinary groups and two containing Pay and err followed by U+202E, with and without a single IOError, produced 293,279 events in 19,478,745 bytes. At 691×520 the prior build hid the end of the logger warning and Pay in both scoped rows. End, Up, Down and Home on global and scoped pages at the four target widths reached 32 positions. Previously 3 positions lost the warning or short name. Now all 48 affected field observations include the warning, short name and full code. Both counts and focus stayed visible. The same nine pattern pages were returned with no source reads during navigation.
- Layout-only substitutions combining one or both warnings with long text, encoding notices and extreme counts at six widths went from 4 failures in 126 cases to zero. The FS-144 exception comparison also passed at 32 real positions and 42 simulated layouts. These small fixtures and display substitutions do not measure huge-file performance.

## Expected Files

Desktop CSS and frontend tests, plus this task.

## Risks

Moving counts too often, losing the logger name, unnecessary horizontal scrolling and clipped focus.

## Open Questions

None.

## Review Focus

Warning and short code visibility, count precision and keyboard access in both layouts.

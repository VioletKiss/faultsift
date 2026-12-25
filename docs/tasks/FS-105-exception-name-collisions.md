# FS-105: Distinguish exception classes with the same short name

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Help investigators choose the right pattern when two Java exception classes on the same result page have identical short names but different packages.

## Context

FS-053 shortens the deepest known cause or primary class for each row. Equal messages and a shared class basename can produce identical visible and accessible row names. Showing the entire package on every row consumes the narrow list before reaching the useful part. Compare available names on the current page and show just enough package components to distinguish the conflicting classes.

## In Scope

Pattern list presentation, focused tests, packaged desktop comparison and the task record. Reuse existing bounded class previews. Keep the full preview as the row hint tooltip and in the selected evidence actions.

## Out of Scope

Changing pattern identity, group order, counts, selection, analysis, source navigation, IPC, class preview limits, inferring missing class information or comparing across pages. No scans, new dependencies, global caches or release changes.

## Dependencies

FS-053 exception hints, FS-054 original class links, FS-063 result navigation and the verified FS-104 desktop chain.

## Technical Constraints

Work only with up to 20 already returned rows and their class previews of at most 192 bytes plus the truncation mark. Keep the calculation local to the page and independent of total groups and log size. Preserve current compact row clipping, full tooltips and accessible button text. Do not add focus stops, commands, listeners or file reads.

## Acceptance Criteria

- For distinct complete class names that share a basename, display the shortest trailing sequence of whole components that distinguishes each from its peers. Use the complete name when it is itself a suffix of another. Keep case and nested class markers intact.
- An unambiguous class stays short. Identical full names alone do not force qualification. Use the deepest available primary cause before the primary class. Keep partial labels, missing classes and truncated previews intact.
- Recalculate on page and minute changes without stale qualifiers. Keep the row identity, focus, activation and full selected evidence independent of the label.
- Verify readable ordinary collisions, accessible names and native tooltips at compact widths. Very long labels retain the existing single-line ellipsis and expose their entire calculated text to assistive technology.

## Test Cases

Equal logger and message, shared package tails, exact duplicates, unqualified suffixes, case differences, nested classes, partial recognition, unknown classes, truncation, switching scope and page, keyboard selection and original class verification.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs105-nav-1
git diff --check
```

Compare a small synthetic file in Windows WebView2 on the prior and updated executable using at least two widths. Inspect the row text, accessibility tree, focus, selected source and layout. Check command counts in frontend tests. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- The original implementation failed both new tests. The updated desktop passed 155 frontend tests, 26 portable driver tests, formatting, lint, type checking, both builds and diff checks. A separate comparison against a suffix-expansion oracle used 10,000 generated pages and 99,983 rows in both orders, including a page of 20 long shared suffixes. Every complete class had the expected label.
- The same 1,906-byte synthetic file at 660 × 520 and 691 × 650 produced identical visible and accessible FaultException labels on the earlier build. The updated rows showed api.io.FaultException and db.io.FaultException and retained their full titles. Selecting a minute restored the short name. Long qualifiers kept a single line and remained available in the accessibility tree.
- Each updated WebView2 run passed 16 checks including native keyboard input, primary and cause details, selected original bytes and layout. The initial baseline probe expected Ctrl+Enter to focus the source itself. Correcting the probe to expect the reader heading followed by source focus on explicit class activation allowed a complete comparison. The standard Windows navigation run passed all 67 checks.

## Expected Files

Desktop investigation presentation, tests and this record.

## Risks

An incorrect qualifier can imply a class the parser did not return. Mistaking a package prefix for a complete class or retaining off-page peers can make a row misleading. Clipping remains possible on extremely long names.

## Open Questions

None.

## Review Focus

Exact suffix comparison, truncated previews, page ownership, selected class actions, bounded work, accessible labels and scope isolation.

# FS-087: Compare minute bars across timeline pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Give equal event counts the same visual weight when comparing minutes on different pages. Keep an explicit way to inspect smaller signals on a quiet page.

## Context

The three bars use the largest count in the visible page, so the same count can fill a column on one page and appear tiny on another. The pattern occurrence column also has a different physical width from the severity columns. The summary already contains exact peaks across the occupied timeline. Use those to avoid reading other pages. A single global scale can obscure a much smaller local change, so retain page-relative scaling as an explicit option.

## In Scope

A shared full-file scale for timed WARN, ERROR and pattern occurrences, an optional current-page scale, an exact scale label, equal bar track widths, styling, tests and Windows comparison.

## Out of Scope

Scoring, filtering, new series, combining overlapping series, changing buckets, loading neighboring pages, persistent settings, new analysis or backend changes.

## Dependencies

Continue FS-086. Keep FS-046 and FS-072 peaks, FS-060 group counts, FS-076 paging and FS-077 scope navigation.

## Technical Constraints

Use the existing three optional peaks and at most the current 16 rows. Use exact counts when choosing and labelling the maximum. Numeric approximation is allowed only for drawing a proportion. No additional IPC, timers, dependencies, file reads or cached pages.

## Acceptance Criteria

- Default to one common scale across the file. At the same viewport, equal counts in WARN, ERROR or pattern occurrences draw equally long bars even on different pages. Zero draws no bar. Never include distinct group counts, untimed totals or sums of overlapping series in the maximum.
- On multi-page timelines, identify the scale and exact full-width count. Offer a keyboard-accessible option to scale all three series to the busiest count on the current page. Preserve it across navigation in the same session and clear it on successful replacement. Keep one-page and empty timelines free of redundant controls.
- Changing only the scale must keep the selected minute, group, evidence, scroll and focus intact. Keep counts and peak jumps exact and independent of scaling. Avoid clipped numbers, horizontal scrolling and misplaced column labels on compact screens.

## Test Cases

Distant peak, missing series, ties, zero counts, same count across pages and columns, exact values above the JS safe integer limit, individual and empty pages, selected evidence, failed read and retry, replacement and keyboard navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs087-nav-1
git diff --check
```

Compare rendered bar lengths against known counts on opposite sides of a page boundary with a small synthetic log. Exercise 660 × 520, 691 × 650 and a wider desktop window. Verify actual key activation, preserved source and absence of horizontal overflow. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

Windows used 39 timed WARN and ERROR events in 20 occupied minutes, all matching patterns. The first page peaked at three occurrences, the second at twelve. At 660 × 520 the previous build drew three WARNs at 78.95 and 19.73 CSS pixels on adjacent pages. With the new default, all three series at that count spanned 21.89–21.91 pixels on both pages, 11 pixels at 691 × 650 and 19.81 pixels at 1280 × 800. Space toggled the first page to full width without disturbing focus, the selected minute, the global first sample in hex or scroll positions.

The initial local driver incorrectly expected the first match within a minute. After correcting its sample expectation to the first in the file, the same build passed 11 checks at each size and 37 standard navigation checks. All 106 frontend tests and 15 driver tests passed.

## Expected Files

Desktop timeline, CSS, frontend tests and this task record.

## Risks

A dominant peak hiding small counts, mixing counts with cardinality, scale flicker on late reads, unequal physical widths and confusion between per-page and file-wide maxima.

## Open Questions

None.

## Review Focus

Accurate scale semantics, bounded data, peak behavior, geometry, state and accessibility.

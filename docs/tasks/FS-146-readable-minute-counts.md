# FS-146: Keep exact minute counts readable across timeline widths

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Read the three plotted minute counts and the distinct group count without mistaking a wrapped digit for another value.

## Context

In the FS-145 Windows build, a real Logback minute showed 157,33 with the final 1 on a line by itself under ERROR and matching events. Both the smallest two-column window and the first width above the 840 px layout transition were affected. The peak and accessible name were correct.

## In Scope

Size the existing minute columns for common counts and give larger values break opportunities between thousands groups. Retain the full timestamp, exact text, scale and keyboard and pointer behavior.

## Out of Scope

Changes to counts, ordering, grouping, timing, queries, IPC, Tauri permissions, unrelated summaries, graphs, dependencies, huge-file measurements or releases.

## Dependencies

Accepted timeline and desktop decisions, the existing scale and distinct group count, FS-088 minute gaps, FS-137 pointer stability and verified FS-145.

## Technical Constraints

Keep the header and every row on the same grid, with equally sized WARN, ERROR and pattern tracks. Only use the existing bounded page. Keep decimal string precision, locale formatting and the existing limits. Do not measure text at runtime, abbreviate values, shrink the type, force horizontal scrolling or insert invisible text into copied counts.

## Acceptance Criteria

- In Windows WebView2 at 660, 691, 720, 840, 841 and 1050 pixels wide, six-digit counts such as 157,331 and 135,948 and up to 16,384 distinct groups each fit one line in their own columns. Leave the regular date and clock intact.
- Longer counts through the largest unsigned 64-bit value stay complete. At these widths wrap them after a comma when needed, preserving each thousands group, exact text and the accessible name. Keep bar proportions and column alignment.
- Keep minute focus and selection visible, with a single Tab stop. Selecting and clearing a minute should request the same scoped and global pages, without extra timeline or source calls. Preserve the gap, page scaling and existing desktop navigation.

## Test Cases

Zero, ordinary counts, simultaneous six-digit values, seven or more digits, values beyond the safe integer limit, a sparse pair of real minutes, pre-epoch and extended dates, two-column transitions and a single-column window.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs146-nav-1
git diff --check
```

Compare the previous and updated Windows builds against the same repeated-event Logback fixture. Measure the actual text, row and header cells, focus, selection and IPC. Check larger substituted display values separately. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The new regression test failed on the old implementation. All listed checks then passed on Windows, including 263 frontend tests, 49 portable checks and 129 packaged desktop navigation checks.

- The same 19,478,745-byte Logback input produced 293,279 real events in two minutes. At 691, 720 and 841 px the previous build split off the last digit of both ERROR and pattern totals. Across six widths, 24 of 96 numeric cell observations wrapped before the fix and none after. All 24 keyboard selections and clear actions kept the focused row visible, with identical scoped and global results and one pattern request each. Only the initial timeline was requested, with no source reads.
- Separate display-only timeline responses covered 16 rows at each width, including pre-epoch, year 9999 and an extended year, 16,384 groups and counts through 18,446,744,073,709,551,615. Incorrect breaks fell from 225 of 384 numeric cells to zero. Text and accessible names matched, header and cell edges aligned and bar widths differed from the calculated widths by less than 0.02 px. Regular dates stayed together. The signed extended date still wraps at 691 px as before.
- An extra local FS-088 driver first rejected the newer neighbor labels. With the expected one and four occurrences included in a temporary copy, all 11 scale, gap, navigation and evidence checks passed at each of 660×520 and 691×650. No tracked driver or product assertion was relaxed.

## Expected Files

Desktop investigation view, desktop CSS, focused frontend tests and this task.

## Risks

Misreading a split count, moving a bar under a different header, clipping a date, changing text copied from a cell or moving focus between minute clicks.

## Open Questions

None.

## Review Focus

Exact decimals, break placement and column widths near both existing breakpoints, row stability and unchanged request bounds.

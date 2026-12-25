# FS-100: Read the end of the previous source page

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Read the log immediately before the current source page, including the lead-up to a selected exception, without scrolling through a whole page to reach its last line.

## Context

The reader remounts its source on each bounded page read. A new page starts at the top even when the user navigates backward. Looking only at the page number cannot distinguish Previous from Return to sample or a direct jump. Keep the intended edge with the current destination and preserve ordinary keyboard paging.

## In Scope

The initial scroll position of a page reached via Previous, including recovery from failed reads. Exercise the page edges in the desktop navigation check and focused component tests.

## Out of Scope

History, caching, prefetch, shortcuts, page boundaries, changes to event or sample selection, file access and IPC, new dependencies or large benchmarks.

## Dependencies

Continue FS-099. Preserve FS-051 direct sample tail, FS-056 control focus, FS-066 byte navigation, FS-075 retry and FS-099 mode switching.

## Technical Constraints

Use the existing one-page request, existing relative page index and the rendered source pane's actual extent. Do not retain a second page, request extra bytes or infer direction from a negative number. Do not move focus on ordinary paging, reapply an old scroll position on unrelated renders or introduce delayed scrolling.

## Acceptance Criteria

- Previous displays the bottom of its destination in text or hex, whether before, inside or after the selected sample. A short page fits normally. Repeated keyboard steps retain the same control and stop at the file boundary.
- Next and Return to sample display the start. After Previous lands on page zero, Return to sample scrolls that page to its start without a read and then becomes unavailable. Direct jumps keep their own reveal behavior. Preserve exact ranges, annotations, sample, mode, scope and existing marker clearing.
- A manual retry of a failed Previous read restores the same page at its bottom, with ordinary retry focus behavior. Preserve deliberate focus moves and ignore superseded replies. Sample and group changes discard the previous intent.
- No extra commands. The Windows navigation check must reject a build that opens a long previous page at its start.

## Test Cases

Forward and backward steps, negative relative pages, crossing page zero, long and short pages, adjusted UTF-8 boundaries, hex mode, retry, moved focus, a superseding sample and unrelated renders.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs100-nav-2
git diff --check
```

Run a negative control against FS-099 and compare on small synthetic logs in compact and wider Windows WebView2 windows. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed, including 142 frontend tests, 23 portable driver tests and all 59 Windows navigation checks. The updated driver rejected FS-099 on the first backward step from the last file page. Separate probes with the same 38,543-byte input reproduced the hidden last line on 12 long backward steps each at 660 × 520 and 1280 × 768.

The final build passed 36 checks each at 660 × 520, 691 × 650, 960 × 768 and 1280 × 768. Each run included 13 long backward steps, negative pages through −5, text and hex, a short first page, disabled endpoints and both keyboard and pointer input. The probes observed 29 page reads after initial selection. Returning from the end to the start of the already loaded sample page issued no command. All fixture hashes were unchanged.

## Expected Files

Desktop source panel, frontend tests, navigation driver and guide, this record.

## Risks

Aligning the wrong control, late scroll after a user moves away, treating a retry as a fresh forward page, stale state on a different sample, focusing the reader on every page, or losing a direct jump.

## Open Questions

None.

## Review Focus

Direction vs. absolute destination, focus ownership, metadata preservation, one bounded request per action, and genuine long-page evidence.

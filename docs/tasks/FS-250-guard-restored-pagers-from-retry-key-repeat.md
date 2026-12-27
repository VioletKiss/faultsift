# FS-250: Keep a held retry key from skipping the recovered page

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Give investigators a chance to read the restored page when they hold Enter on Retry.

## Context

FS-076 restores the paging direction after a failed turn. FS-082 guards the Retry button and FS-089 guards restored rows. At a nonterminal page, Enter repeats can reach the restored arrow while the retry key is still down. On FS-249 this skipped the recovered page in all 20 Windows cases. Disabling repeat on every arrow would remove ordinary continuous paging.

## In Scope

Handle Enter repeats that reach a timeline or pattern pager arrow following a keyboard retry. Preserve the deliberate next or previous action and add regression checks.

## Out of Scope

Normal held-key paging changes, new shortcuts, source paging, read policies, data analysis, permissions, dependencies, large files and release work.

## Dependencies

FS-076 directional recovery, FS-082 deliberate retries, FS-089 list entry and FS-247 heading ownership. Continue from FS-249.

## Technical Constraints

Limit handling to the restored arrow and its current focus lifetime. No timers, global listeners, extra commands or extra renders. Use the existing repeat guard and pending turn identity. Keep the 200 ms progress interval.

## Acceptance Criteria

- A keyboard retry restoring an enabled arrow retains the recovered page, focus and request count through repeated Enter before release. Cover both lists and both directions.
- A new deliberate press, Space or pointer can turn the page. Ordinary held Enter on arrows can still continue paging. Do not block editing, composition or input on other controls.
- Do not carry the guard across focus changes, other pages, scope or session changes. Keep the disabled edge, repeated failures, late focus and deliberate retry behavior.

## Test Cases

Repeat before and after completion, release, fresh keydown, blur, both directions and lists, pointer recovery, ordinary paging, edge ranges and focus departure.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs250-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs250-recovery-1
git diff --check
```

Compare FS-249 and candidate Windows apps on the 49-minute Spring log with controlled failures. Hold Enter across a real successful retry and send native repeats to the restored arrow. Check actual key and click targets, requests, ranges and deliberate next actions. Exercise ordinary repeats separately. Verify fixture hashes and exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Five keyboard retry tests failed on FS-249. All 20 focused cases passed after the change. The listed commands passed with 561 frontend tests, 118 portable checks, 203 Windows observations identical to FS-249 and eight recovery checks. Seven navigation hashes matched and 14 exclusive locks passed.

Five Windows pairs compared FS-249 (61f0be5c) and FS-250 (6ae80764) with a 27,939-byte Spring log and widths of 660, 691 and 960 pixels at height 520. Use keyboard and pointer variants for the first turn and include replacement progress at two sizes. Fail the turn to page two from either side on both lists. Press Enter on Retry, repeat while the real page is pending and repeat on the recovered arrow before release.

FS-249 fired an extra click on all 20 recoveries and left page two. FS-250 kept the same page and focus through two repeats each, 40 trusted repeats in total. Only the retry click occurred before release. A fresh Enter continued in the original direction on all 20. All ten ordinary continuous paging sequences still advanced. Requests, ranges and first rows matched after the deliberate turns. All ten probe input hashes and exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests and this task.

## Risks

Suppressing continuous browsing, guarding the wrong field, dropping deliberate clicks or allowing a repeated Enter to change the page.

## Open Questions

None.

## Review Focus

Retry versus ordinary paging, key and focus lifetimes, no extra reads, native activation and cleanup.

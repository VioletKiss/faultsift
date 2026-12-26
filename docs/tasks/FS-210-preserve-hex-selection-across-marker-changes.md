# FS-210: Preserve selected hex evidence across same-page marker changes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a user's exact native hex selection available for copying when a marker moves, appears or disappears on the same evidence page.

## Context

The FS-160 selection guard leaves same-mode selections alone. Moving a marker still splits and replaces annotated text nodes. In packaged WebView2 on FS-209, selecting the thirteen bytes [306, 319) backwards and activating Next byte leaves only the first two selected. Selecting [314, 321) loses the selection entirely. Both keyboard and pointer activation reproduce this on the desktop navigation fixture.

## In Scope

Preserve the two directed selection positions during a committed marker change in the same immutable hex page. Include annotated spans, separator spaces, individual digits and range boundaries. Keep focus and navigation guards intact.

## Out of Scope

Clipboard integration, changing how users select data, carrying a range across a mode, page, file or sample change, new commands or shortcuts, changes to rendering or paging policy, IPC, dependencies and release work.

## Dependencies

Verified FS-209. FS-080 stepping, FS-101 and FS-109 range mapping, FS-111 keyboard return, FS-159 and FS-160 selection ownership, FS-161 native controls.

## Technical Constraints

Use the existing bounded reader and marker structure. A snapshot immediately before DOM replacement covers all local paths without retaining a live range between actions or reimplementing native mouse selection. Keep just two positions through the synchronous update. No extra work proportional to bytes for ordinary unselected stepping, no per-byte elements, listeners, timers, focus calls, scroll changes, extra reads or IPC.

## Acceptance Criteria

- Preserve the exact hex characters and direction of a single nonempty internal selection through same-page marker movement, insertion and removal. Include element endpoints, cross-span ranges and single digits. Keep native arrow and Escape protection while selected.
- Do not restore collapsed, outside, mixed or multiple ranges. Do not reapply an old range when changing mode, page or sample. Preserve the current focus policy, original page text, annotations, marker address and command counts.
- Confirm the regression and the fix on the same packaged fixture using keyboard and pointer input. Keep desktop navigation and recovery observations unchanged.

## Test Cases

Forward and reverse selections across and adjacent to the marker, untouched spans, individual digits, spaces, native element boundaries, first or last position, marker removal, mode change, selection guards and fresh evidence.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs210-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs210-recovery-1
git diff --check
```

Compare selection contents, anchor and focus offsets, reader focus, page text, exact marker and requests on a small local Windows fixture before and after the change. Check navigation, recovery, fixture digests and exclusive access after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The backward selection regression failed on FS-209 and passed on the candidate. All listed commands passed, including 472 frontend tests, 97 portable checks and the locked production build. The focused DOM test suppresses the temporary heading focus because jsdom collapses a selection on focus changes. Multiple ranges use a simulated count.

On Windows with the 38,543-byte navigation fixture and first page [207, 8399), set the native selection in the annotated hex reader and move the marker from 306 to 307. On FS-209 both keyboard and pointer activation truncated [306, 319) to two bytes and collapsed [314, 321). In the candidate, twelve cases per run passed at 660 × 520 and 1280 × 768 with each input method. Checked exact directed positions, text, marker, focus and page content for moves, removal and insertion, including single digits, a space and a selection through the final digit. No extra commands. Verified native selections without accessing the clipboard.

A separate run observed no restoration call for a caret, mixed or outside selection, or page turn. All seven probe inputs retained their digests and passed exclusive locking after exit. All 180 Windows navigation observations matched FS-209 and the eight recovery checks passed across four profiles.

## Expected Files

Desktop investigation, source selection helpers, focused frontend regression tests and this task.

## Risks

Stale range ownership, reversing a drag, changing focus or scroll, offset errors at annotations and unbounded work on common navigation.

## Open Questions

None.

## Review Focus

The pre-mutation snapshot and restoration boundary, precise character positions, no new reads or page copies retained and no changes to text-mode semantics.

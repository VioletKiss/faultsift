# FS-216: Keep minute lookup feedback and the focused field in view

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let an investigator see a missing minute, available choices or a retry alongside the time they entered. Keep keyboard focus visible during a retry.

## Context

On FS-215, at 691 × 520, a wrapped filename can put the minute input at y=486–514. Submitting an unoccupied minute then places both choices and the notice at y=520–605. Even with a short name, scrolling the retry button to y=4 and activating it sends focus to an input at y=−30 to −2. The user can no longer see which time they are editing.

## In Scope

Reuse the existing edge calculation for the minute locator's loading, missing and failed states. Guard the adjustment by current focus, live feedback and the scroll position retained by that lookup. Preserve typed values and the current evidence until a deliberate destination is selected.

## Out of Scope

New commands, changing lookup results, changes to exact-match navigation, backend, file processing, retries for unrelated reads, dependencies, polling and releases.

## Dependencies

FS-062, FS-096, FS-137, FS-180 and verified FS-215. No dependency changes.

## Technical Constraints

Keep the focused field and its whole response block together when space permits, below sticky progress. Reveal only on an explicit attempt and its current response, with minimum movement. Do not follow the user on subsequent scrolls or during unrelated renders. No global listeners, timers, delays, new requests or unbounded state. Keep pointer stability and protection from obsolete results.

## Acceptance Criteria

- From a bottom-edge field, a valid submit reveals loading, a gap including both available neighbor buttons or a failure including retry. A retry with the input above the viewport restores the visible focused field even while loading. Leave a visible pair still.
- Keep a user's new scroll position or focus while a delayed reply arrives. Preserve Escape, draft edits, session and scope retirement, explicit choices, existing validation behavior and focus transfer to actual hits.
- Keep selected evidence and exact byte until a destination is chosen. One lookup per explicit attempt, no extra page or source commands, no implicit neighbor choice.

## Test Cases

Bottom and top edges, sticky clearance, short and wrapped titles, gap with two choices, retained input on failure, retry, delayed completion after manual scroll or focus transfer, Escape and selection. Recheck existing locator and pointer behavior.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs216-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs216-recovery-1
git diff --check
```

Compare Windows runs on short and wrapped synthetic filenames at compact and split widths. Use a real missing minute, controlled delays, transient failure and replacement progress. Check visibility, hit tests, focus, requests, source identity, digests and exclusive access after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Two focused tests reproduced clipping and hidden retry focus on FS-215. All four focused cases pass after the change, including the two guards for user scrolling and focus transfer. All listed commands passed with 487 frontend tests, 100 portable checks, a locked release build, 185 Windows navigation observations identical to FS-215 and eight recovery checks.

Four Windows pairs used a 24,897-byte Spring fixture with 23 occupied minutes. Omit 00:22 and 00:23 between 00:21 and 00:24. Locate 00:23 at widths 660 and 691 px and height 520 px, using a short filename or a wrapped one (29 repetitions of "node" followed by two spaces each, then "rc-desktop.log"). Also check controlled replacement progress and a cancellation failure. On the wrapped 691 px run, both choices moved from y=520–605 for the whole block to y=431–516 and the retry alert from y=520–549 to y=487–516. Retrying with the input at y=−30 to −2 brought it to y=5–33 during loading. With 139 px reserved it moved to y=144–172. All candidate blocks passed bounds and hit tests while the field retained focus and the user stayed in place.

Delay the real gap reply to test manual scrolling, a move to the submit button and Escape. The scrolled timeline row retained its position under browser scroll anchoring in the compact view. The split view kept the user's new scroll offset. Seven explicit attempts including a controlled failure and retry made seven lookups and retained the same source, marker 5403 and pattern. Only choosing 00:24 requested the second timeline page and the scoped pattern page, with focus on the chosen minute. All eight inputs retained their digests and allowed exclusive locking after exit.

## Expected Files

Desktop minute locator and shared navigation visibility code, focused frontend tests and this task.

## Risks

Hidden retry focus, jumping after a manual scroll, revealing only the first line, selecting a neighbor implicitly or reviving an obsolete reply.

## Open Questions

None.

## Review Focus

Ownership of delayed feedback, the complete response geometry, sticky space, existing request guards and click stability.

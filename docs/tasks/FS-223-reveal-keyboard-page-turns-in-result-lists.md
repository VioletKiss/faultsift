# FS-223: Keep keyboard page turns visible in the timeline and pattern lists

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the focused heading and loading feedback in view during a keyboard turn of either result list.

## Context

FS-076 keeps the panel height while reading and focuses its heading without scrolling. In a 691 × 520 window scrolled down to both pagers, eight keyboard turns on FS-222 put focus above the window while awaiting a real response. Four pattern turns also put the entire loading notice above the window.

## In Scope

Keyboard Next and Previous in the timeline and pattern lists. Reveal the existing heading with room for its outline and the status beneath. Preserve the panel reservation and pointer behavior. Check delayed replies and sticky progress.

## Out of Scope

Changes to page sizes, query order, numeric jumps, retry policy, scope selection, the original evidence pager, loading text, application shortcuts, IPC, dependencies, release or large logs.

## Dependencies

Verified FS-222, FS-076 list paging, FS-089 result retry, FS-096 replacement progress, FS-136 and FS-137 keyboard versus pointer handling.

## Technical Constraints

Use the existing focus handoff and native scrolling. Only reveal at keyboard activation. Do not add listeners, polling or timers. Preserve ordinary pointer position, selection cleanup and protection from late focus changes. Keep the current 200 ms progress cadence.

## Acceptance Criteria

- On keyboard Next or Previous from a visible pager with a clipped heading, the panel heading, focus outline and one loading message are visible while waiting, including under sticky replacement progress. The removed rows cannot be activated. Repeated Enter while on the heading causes no additional read.
- Preserve the same-direction and boundary range destinations on success and existing retry behavior on failure. Respect deliberate moves before a late response. A pointer turn must not scroll back to the heading.
- Preserve prior page contents and order after arrival, scope behavior, panel height reservation and absence of horizontal overflow.

## Test Cases

Both lists, compact and side-by-side windows, scrolled-away and already visible headings, sticky replacement, delayed responses, repeated keys, manual focus changes, boundaries, transient failure and mouse controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs223-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs223-recovery-1
git diff --check
```

Compare actual Windows key and pointer input on the old and candidate applications using a small multi-page log. Hold real responses to measure positions, focus, visibility and request counts. Check fixture digests and exclusive release, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Five focused tests first failed on FS-222. All listed commands passed with the change, including 495 frontend tests, 107 portable checks, a locked release build, 193 Windows navigation observations unchanged from FS-222 and eight recovery checks.

Eight paired Windows runs used a 27,939-byte log containing 49 occupied minutes and 49 patterns. Hold real list responses after requesting pages 1, 2, 1 and 0 in each panel. At widths 660, 691 and 960 px and height 520 px, six keyboard cases included two with sticky replacement feedback and one with the controls near the lower edge and the headings already in view. Of 48 pending turns, 28 headings and 12 notices were outside the usable viewport on the baseline. On the candidate all 48 headings and notices were visible and hit-tested, with room for the focus outline. In the scrolled 691 px pattern case, y=−135 to −115 became y=6–26 and the status moved from y=−82 to −33 to y=59–108. With 83 px reserved above, both headings started at y=89.

Two other pairs used native mouse clicks at 660 and 691 px. All 16 turns retained the baseline window scroll position before activation, during loading and on settlement. The already visible keyboard control case also kept its positions. Page ranges, first rows, counts and requests agreed throughout. Another Enter on the waiting heading made no extra request. All sixteen files retained their digests and allowed exclusive locking after exit.

## Expected Files

Investigation pager, desktop styles, frontend tests and this contract.

## Risks

Unexpected pointer scrolling, jumping to a late result after focus moved, clipping the focus outline or making an extra request at page boundaries.

## Open Questions

None.

## Review Focus

One reveal at activation, native input distinction, pending visibility and unchanged focus handoff.

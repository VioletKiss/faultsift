# FS-134: Keep the focused result row visible through window resizing

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let a keyboard user keep their place in the timeline or pattern list when the desktop window changes size.

## Context

On a 4,024-byte Spring log, pressing End at 1280×800 focused the last minute or pattern on the page. Narrowing to 660×520 left those buttons focused but completely outside both viewports. The minute occupied y 605–638 in a list ending at 563 and the pattern occupied y 951–1004 in a list ending at 929. The window ended at 520. A fixed list scroll offset cannot preserve visibility across wrapping and the change to one column.

## In Scope

Follow a previously visible, focused result button when a window resize would clip it. Keep active byte behavior and the existing row navigation and activation model.

## Out of Scope

Keeping an unfocused selection visible, repositioning on arbitrary layout changes, new shortcuts, pagination, changing column widths or text, backend changes, large-log tests, releases and dependencies.

## Dependencies

FS-063 keyboard browsing, FS-077 scope navigation, FS-127 direct minute focus, FS-131 byte visibility and verified FS-133.

## Technical Constraints

Use bounded geometry checks for the current focus owner. Reuse the existing resize tracking behavior for rows and bytes where their lifecycle agrees. Scope row listeners to the focused result and release them on blur, removal or replacement. No polling, application-wide key handlers, per-row subscriptions, new reads, or state updates on scroll or resize.

## Acceptance Criteria

- When a fully visible focused button is clipped by a change in width, height or both, reveal that same row and its inset focus indicator in the list and the window. Account for the reserved area of a sticky replacement notice. Cover both lists, selected and unselected rows, navigation across the compact breakpoint and repeated resizing.
- Preserve the active row, single Tab stop, selected minute and pattern, displayed evidence and request sequence. Subsequent arrow navigation must work from that row.
- Leave scrolling alone when the row still fits, the user already scrolled it partly or fully out of view, focus moved away or text is selected. Ignore obsolete rows and unchanged window dimensions. Keep the active byte resize behavior intact.

## Test Cases

Top, middle and bottom rows, inner and outer clipping, a sticky banner, width-only and height-only changes, normal key movement after reflow, user scrolling, lost focus, selection, teardown, repeated resizing and retained original bytes.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs134-nav-1
git diff --check
```

Compare the preceding Windows build with the new one using a small multi-row synthetic log and actual WebView2 viewport changes. Check row and list edges, focused element, Tab stop, selection and request sequence. Replay the active byte resize comparison. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 237 frontend tests, 43 portable driver tests and 116 Windows navigation checkpoints. Three targeted tests failed on FS-133. A stricter one-pixel case caught both lists with the initial rounding tolerance. All 19 focused row and byte tests passed after limiting it to half a pixel.

Compared Windows WebView2 at 660, 690, 691 and 1280 px wide with a 4,024-byte Spring fixture containing 16 minutes and 20 patterns. In 80 resizes requiring visibility, 44 clipped the row by more than a pixel and one by exactly a pixel on FS-133. None clipped the row on the final build. The two end rows in the initial reproduction finished at y 487–520 and 467–520. The selected pattern previously at y −130 to −77 after widening now occupied y 0–53.

Across 155 checkpoints, 51 keyboard events and four investigation requests, focus, the single Tab stop, row identity, selection, source hash and call order matched the preceding build. Fourteen control pairs covered scrolling partly or entirely away, loss of focus, text selection and already visible results. Window and list listener counts returned to baseline on blur. Eleven of the 80 resizes used a simulated pending replacement to exercise the sticky progress notice. The separate 77-state byte resize test retained both requests and all 59 active markers.

## Expected Files

Desktop result lists, shared viewport handling, investigation view, frontend tests and this task.

## Risks

Overriding deliberate scrolling, responding to stale focus, moving to a selection instead of the browsed row, rounding at scroll boundaries, leaking listeners or regressing marker behavior.

## Open Questions

None.

## Review Focus

Focus ownership, real nested scroll behavior, resize and scroll ordering, sticky offsets, lifecycle cleanup and unchanged navigation and request counts.

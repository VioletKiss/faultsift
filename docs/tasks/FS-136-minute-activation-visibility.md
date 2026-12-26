# FS-136: Keep the active minute visible when toggling its scope

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep keyboard focus visible on the same minute after a user selects it or clears its scope from the timeline.

## Context

At 660×520 and 690×520 on FS-135, End left the last minute at y 487–520. Pressing Enter opened the 105 px navigation hint above the list. The button retained focus at y 592–625, fully outside the window while the scoped pattern page was pending and after it arrived. At 691×520 the same action left the row visible. Clearing or changing scope can also remove the hint above the list.

## In Scope

Check visibility across direct keyboard activation of a timeline button. Cover Enter and Space, selection, clearing, switching, empty results, late reads and pointer controls.

## Out of Scope

Changing focus targets, automatic pattern entry, sticky layout, shortcuts, pointer behavior, neighbor steps, reader jumps, new requests, backend changes, dependencies or large-log tests.

## Dependencies

FS-063 row focus, FS-077 scoped navigation, FS-127 reader jumps, FS-134 resize visibility and verified FS-135 desktop regression.

## Technical Constraints

Use the current activation and committed scope change only. Avoid a persistent scroll policy, timers, extra listeners, new state, or waiting on pattern results. Keep existing list alignment, pointer selection and native button behavior.

## Acceptance Criteria

- When a fully visible focused minute becomes clipped by selecting, clearing or switching the scope via keyboard, reveal the same button and focus outline in the list and window. Handle both edges, including reserved space under a replacement notice.
- Keep native Enter and Space, held Enter suppression, a single Tab stop, current selection and Right/Left transfers. No extra pattern or timeline requests or automatic move to the pattern panel.
- Avoid additional scrolling for pointer input, a visible result, an already scrolled-away row, unrelated focus or a later pattern response. Do not undo browsing while a response is pending.
- Preserve compact and two-column layouts, pattern and reader navigation, byte visibility and focus retention on resize.

## Test Cases

End then Enter, Space on the selected row, switch to a minute without a pattern, top and bottom clipping, delayed response, deliberate scrolling before and after activation, moved focus, a pointer click, a sticky offset and unchanged geometry.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs136-nav-1
git diff --check
```

Reproduce with a small synthetic log and genuine Windows WebView2 keyboard input. Compare focus, list and window bounds, requests and selection on both sides of the compact breakpoint. Hold a real pattern page response and check before and after settlement. Repeat the focused result resize comparison. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 245 frontend tests, 45 portable driver tests and 120 Windows navigation checkpoints. Four focused tests caught the missing adjustment on FS-135. All eight focused cases now pass.

Compared the Windows builds on a 4,024-byte Spring log at 660, 690 and 691 px wide. The 142 checkpoints covered 41 keyboard and four pointer activations. Each build issued the same 45 pattern page requests. The probe delayed 44 real responses and simulated a pending replacement banner for the final four activations. Right and Left transferred focus three times in each direction.

Of 79 checkpoints requiring visibility, 21 clipped the minute on the preceding build, including two by a single pixel. All 79 now kept the row and focus ring visible. The last row remained at y 487–520 with the same inner list offset of 338 before and after the pending page arrived. Manual scrolling and focus moves during the delay held. The pointer controls matched their previous positions, including an already focused bottom row that moves below the viewport on a mouse click. Top-edge clipping on clearing was covered with simulated geometry. It did not occur on the Windows fixture.

The separate 155-state resize run retained all 80 active results, with the same keyboard sequence and four investigation requests.

## Expected Files

Timeline activation and result row visibility helper, frontend tests and this specification.

## Risks

Overriding a deliberate scroll, mistaking a pointer click for keyboard activation, following a late result, losing the row reference on deselection, and introducing extra layout work.

## Open Questions

None.

## Review Focus

Activation ownership, pre-change geometry, timing of correction, no extra scroll on late results and compatibility with existing navigation.

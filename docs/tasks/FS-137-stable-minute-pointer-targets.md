# FS-137: Keep minute rows under the pointer across scope changes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let a user click a minute again to clear it without accidentally filtering to a different minute after the layout changes.

## Context

At 660×520 and 690×520, clicking y 503 on the last row changed the button at that coordinate from minute 16 to minute 13. The new 105 px hint occupied space above the list. Two clicks at the same position therefore requested buckets 900 and 720 instead of selecting 900 then returning to all time. Even with a 660×1500 window and no outer scrolling, clicking row 8 moved row 5 under the pointer. Window scroll compensation alone cannot keep the target stable there.

## In Scope

Place minute hints and the corresponding scoped activity controls so their presence does not displace timeline buttons on direct pointer selection. Retain keyboard navigation, real pattern double-click and control visibility during adjacent-minute navigation.

## Out of Scope

New actions on double-clicking a minute, changes to filters, action labels, page sizes, data contracts, dependencies, backend code, large-log runs and releases.

## Dependencies

FS-050 adjacent minutes, FS-065 pattern double-click, FS-126 through FS-127 visibility, FS-134 resize and verified FS-136 keyboard activation.

## Technical Constraints

Prefer stable layout over scripted scroll compensation. Keep focus order consistent with visual order. No permanent empty band above the timeline, new pointer handlers, timers, extra requests or synthetic clicks. Keep the same control node through a step and preserve existing scope and source lifecycles.

## Acceptance Criteria

- With an initially visible minute button, showing or removing the compact navigation hint leaves the same row at the same pointer position. Include monitors with no outer scroll. A second click on the same spot toggles that minute off. Verify selected state, single Tab stop and requests.
- Check empty and populated results, switching with neighbor controls present, delayed pattern responses, deliberate scrolling and two-column layouts. Avoid extra movement on settlement.
- Keep Enter, Space and arrow transfers, active-minute steps and direct reader jumps working. Preserve visibility of the stepped row and focused control, including with wrapping hints and either response order. Keep the pattern under the pointer between clicks when opening evidence.
- Retain the existing compact and wide navigation checks and bounded request sequence.

## Test Cases

First, middle and last rows, clearing, switching, single and double clicks, delayed reads, first pattern selection, repeated steps, keyboard focus, no-scroll layouts and the compact breakpoint.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs137-nav-3
git diff --check
```

Compare small synthetic logs on Windows WebView2 with genuine pointer input. Verify hit targets before and after layout, selected minutes, request arguments and focus. Repeat the existing pattern double-click and scoped step exercises, including late responses. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 252 frontend tests, 45 portable driver tests and 120 Windows release navigation checks. The layout test caught the original placement. Two further cases caught a clipped button and a clipped outline during development.

On a 4,024-byte Spring log, WebView2 dispatched trusted mouse input in 30 pairs at the same coordinates. The preceding build hit another minute in 15 pairs and missed the rows in five. All 30 pairs now hit the same row twice, including at 660×1500 without outer scrolling. The 200 checkpoints included controls with a real selected pattern, Enter and Space, 65 delayed pattern pages and manual scrolling. The 67 test activations each requested one pattern page.

Moving the controls below the list initially clipped the focus ring on 15 of 33 steps near the lower edge when a hint wrapped or the last page contained just one minute. Multi-page timelines now keep a full list height on short pages. A partially visible initiating control also gets a nearest-edge correction for its outline. On the 5,059-byte, 33-minute fixture, all 66 steps near either edge now kept the row, text and control visible at 660×520, 691×520 and 691×650. Both delayed response orders retained the same step button.

The 48-minute fixture passed 33 further steps and 39 direct reader jumps. Deliberately scrolling away before releasing either response kept the source within one pixel of its prior position, with the byte marker and 97 px inner scroll retained. Eight UTC and log-local scenarios, including simulated maximum unsigned counts, showed zero pattern displacement between clicks.

Initial review blocked a scroll clamp and feedback collapse above the list. At 660×520 a pending pattern page reduced the outer scroll offset from 530 to 482, moving row 15 under the pointer. Pointer selection now reserves the visible document extent and any expanded locator height. The extra space can remain below the results or within the locator until the next navigation or resize. The 30 pairs above include this case and an empty result. Row 16 stayed at y 0 through the read and clearing.

Four new tests reproduced the missing reservations. In WebView2 at widths 660 and 691 and heights 520 and 1500, eight of 16 additional pairs had failed with an invalid input, a gap, a delayed real lookup or a simulated retryable error. On pointer down the pending lookup must retire without moving the intended click target before pointer up. All 16 pairs now selected and cleared row 8 with one Tab stop, no stale feedback and the exact expected calls. Four late locator replies left focus and selection alone.

## Expected Files

Desktop timeline view and minute locator, styles and focused frontend tests, this specification.

## Risks

Moving a different minute under the cursor, losing the focused step when a page loads, pushing the focused action beyond the viewport, shifting a clicked pattern, scrolling after the user has left or coupling layout to a fixed window size.

## Open Questions

None.

## Review Focus

Actual pointer coordinates, control identity, late page settlement, keyboard order, clipping and absence of extra reads.

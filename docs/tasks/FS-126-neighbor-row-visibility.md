# FS-126: Keep the selected timeline minute visible after a neighbor step

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

After stepping to the selected pattern's next or previous active minute, keep its timeline row in view when the destination hints finish loading.

## Context

The timeline reveals its selection when the page or position changes. A separate neighbor response can wrap a long distance and count onto additional lines above the list. In the 691×650 WebView2 comparison for FS-125, the last selected row then extended about 15 pixels below the window on FS-124 and 31 pixels on FS-125. The focused button and the row within the inner list were both visible in their respective containers. Checking only those two conditions missed the window clipping.

## In Scope

Correct a clipped timeline row after a successful scoped neighbor response while the step control still owns focus. Add regression coverage for read order, visible controls and deliberate changes of focus or scroll.

## Out of Scope

Reassigning focus, changing initial activity jump behavior, new keyboard actions, layout redesign, other results, changing command data, new dependencies or large-file runs.

## Dependencies

FS-049 activity destinations, FS-050 stepping, FS-081 spacing and verified FS-125 counts.

## Technical Constraints

Use the current mounted minute row and panel-local focus. Do not impose a fixed height for the longest possible hint on every window. No observers, global listeners, timer, extra reads or new persistent state for result pages. Keep the existing timeline reveal when its rows arrive last.

## Acceptance Criteria

- After stepping with the keyboard, both the focused control and selected minute are visible in the compact window, with the row inside the timeline list, including when a late neighbor reply adds multiple lines above the list.
- Avoid scrolling in response to an unrelated, stale or failed read or when the current row fits. Do not refocus anything or restore the viewport after the user has moved focus elsewhere or scrolled away from the controls.
- Preserve the selected pattern, original evidence position, horizontal layout, distances, counts, page destinations and request sequence.

## Test Cases

Same-page and cross-page steps, a late long hint, a timeline page arriving after the hints, focus leaving during the read, scrolled-away content, endpoints and retry. Include a sparse last minute at the bottom of a two-column window.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs126-nav-2
git diff --check
```

Run a small Windows synthetic comparison at 660×520 and 691×650. Check both the control and the row against the viewport after settlement, plus the row against the list. Exercise UTC and log-local gaps, cross-page stepping, delayed replies and retained evidence. Compare with the preceding Windows binary. Require independent review and full-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 201 frontend tests, 39 driver tests and 106 Windows release navigation checks. The targeted clipping case failed on the preceding implementation. Sixteen targeted tests passed with the fix.

On a 6,784-byte UTC log with 48 occupied minutes, WebView2 visited rows 16, 32 and 48 at 660×520, 691×520 and 691×650. Four of 33 settled cross-page steps clipped text on FS-125 after holding the neighbor result until the page arrived. All 33 now showed the row, text and focus ring together, including the opposite response order. Each run retained the same 35 calls, hex evidence, marker and scroll position.

Replaying the FS-125 UTC and log-local fixtures removed clipping from six of 40 same-page step and boundary checks. All 40 completed with both control and row in view, as did eight separate steps with simulated maximum counts. The request sequences matched the baseline. Initial and repeat activity jumps were recorded separately. The timeline heading can still be above the window on a short two-column layout when jumping from the reader, outside this step-only change.

Initial review blocked the reverse order after manually scrolling away. With the step button still focused outside the window, releasing a delayed timeline page displaced the original source by 799 px at 660×520 and 434 px at 691×520. Both response orders now keep the reader within one pixel of its previous position and still align the timeline internally. Three tests caught the old behavior when scrolling away, switching directions or leaving and returning to the button. Repeated all checks with fresh output directories after sharing the focus guard.

## Expected Files

Desktop investigation, focused frontend tests and this task.

## Risks

Pulling a reader back to the timeline, stealing keyboard focus, assuming read order, adjusting a stale row or trading off visibility of the active button.

## Open Questions

None.

## Review Focus

Current reply, focus and scroll ownership, actual row edges in the window, bounded work and unchanged evidence.

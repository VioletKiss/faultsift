# FS-118: Return to the sample start within the displayed page

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let users get back to the beginning of a stack trace after scrolling or locating bytes within its first page.

## Context

The existing 回到样本 control checks the page number and the last Previous request. It reports that the sample is at its start even when a long first page has been scrolled or a byte is marked. Conversely the last Previous request can describe a position that the user has since left. An absolute byte lookup can also return page zero. Issuing a relative page request for that same page would reread it unnecessarily.

## In Scope

Use the live reader position and confirmed marker to determine local return availability. Preserve the established cross-page behavior. Exercise manual scrolling, byte markers, absolute reads and both view modes.

## Out of Scope

New controls or shortcuts, saved history, additional pages or requests, changes to parser, IPC, event boundaries, status polling, permissions, dependencies or large-file work.

## Dependencies

FS-056 stable paging, FS-066 byte jumps, FS-099 text positioning, FS-100 previous-page alignment, FS-109 byte ranges, FS-115 hex reuse and FS-117 focus ownership.

## Technical Constraints

Keep local scroll work independent of the file and page lengths. Do not reformat or rerender the evidence for scroll updates. Do not listen on the window, measure the full content on every scroll or retain a retired pane. Do not change the active read key to return locally. Preserve one bounded query for an off-page return and the 200 ms open interval.

## Acceptance Criteria

- On the first sample page, enable 回到样本 when scrolled down or when there is a confirmed byte marker, including at zero scroll. Disable it with the correct boundary hint when back at the top without a marker. Follow manual scrolling in both directions, including after Previous. Do not treat a draft as a confirmed marker.
- Local activation returns the existing pane to the top, clears the confirmed byte, range and associated feedback, retains the sample, scope, raw page, text or hex mode and keeps the same control focused and visible when using the keyboard. No command, even when the current first page came from source_at_byte.
- A return from another page loads exactly the first page. Pending or failed pages have no local action. Keep retry, previous alignment, repeated activation guards and file boundaries intact. Replacing the page, sample or session discards obsolete scroll state.
- Verify real scroll and activation, including small windows and a long stack trace. No focus changes on scrolling, extra requests or repeated page processing.

## Test Cases

Manual scrolling and returning to the top, Previous and Next, first and last samples, text and hex, local selection and single byte, an absolute return to page zero, an off-page return, temporary errors, late scroll events, retired nodes, keyboard and pointer activation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs118-nav-1
git diff --check
```

Compare the previous and new Windows release builds on a small synthetic file with a scrollable first page. Check visible controls, exact bytes, marker state, scope, scroll and request counts in compact and wide windows. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- All four focused cases reproduced incorrect button availability on FS-117. On the revised implementation, formatting, lint, type checks, 182 frontend tests, 34 driver tests, both builds, 95 Windows navigation checks and the diff check passed. A proxy counted zero raw byte accesses while scrolling a full 8,192-byte page in either mode.
- At 660×520 and 1280×768 with a 19,944-byte synthetic log, press End on the first page. FS-117 still reported the sample start at scrollTop 3,502 and 3,385 respectively. It also refused to clear a first-byte marker at the top or a marked selection at 3,844 and 1,872 pixels. Following Previous and then Home, the control stayed enabled at the actual start.
- The updated build passed 37 checks at each size. Keyboard and pointer returns reset the scroll position to zero with the same pane, selected scope, exact page content, mode and visible focused button. A confirmed selection and its byte feedback cleared. Pure scrolling did not mutate the source content. Each run used six relative reads and one absolute lookup after initial selection. All local returns added zero requests, including the one from the absolute result. Returning from another page added exactly one relative read.

## Expected Files

Source controls in the investigation view, desktop frontend tests and this record.

## Risks

A stale boundary hint, unnecessary full page work on scroll, reading an absolute result again, losing focus, changing sample or clearing a marker without returning to the first line.

## Open Questions

None.

## Review Focus

Scroll ownership and cleanup, local versus cross-page input, activation guards, render costs, position after layout, keyboard focus and late results.

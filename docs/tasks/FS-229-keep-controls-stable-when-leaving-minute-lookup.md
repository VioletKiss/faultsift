# FS-229: Keep controls stable when leaving a pending minute lookup

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the action a user presses during a minute lookup under the pointer through release. A discarded lookup must never replace the intended evidence.

## Context

At 660×1500 in WebView2, pressing the center of the highest-frequency action or either next-page button removed the busy line before release. All three buttons moved up 21 CSS pixels. Releasing at the same point did nothing and left the previous evidence visible. A two-column timeline at 691×900 also lost its click. FS-137 already covers minute rows.

## In Scope

Extend the measured minute form reservation to pointer presses in the investigation while a pending lookup loses focus. Preserve the existing minute row reservation and invalidate the request immediately.

## Out of Scope

New navigation, permanent placeholder space, backend or IPC changes, dependency changes, large-file measurements and releases.

## Dependencies

FS-137 minute selection, FS-228 pointer paging and ADR 0008.

## Technical Constraints

Use the actual rendered height. Do not hard-code offsets, replay clicks, intercept default input or introduce timers. Keep the draft. Allow a transient reservation across repeated pointer actions until refocus, form replacement or resize. Do not add a reservation on ordinary keyboard travel away from the form to non-minute controls.

## Acceptance Criteria

- Keep the pressed action in place across blur and a late lookup success or stale error. Clear the busy message immediately. No stale scope, focus or evidence changes.
- At the original coordinates, a single release activates the intended control once. Verify page, scope and evidence as applicable, including changing from a prior pattern to the most frequent one.
- Preserve minute row behavior and release transient space when the form is revisited, remounted or the window resized. Retain native keyboard travel and manual scrolling.

## Test Cases

Delayed valid lookup, late success and file change, highest frequency, timeline and pattern paging, pattern selection, peak and scale controls, compact and two-column windows, selection and cleanup.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs229-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs229-recovery-1
git diff --check
```

Compare preceding and candidate Windows builds with trusted input in WebView2 on a small synthetic Spring log. Separate mouse press and release at one coordinate with the delayed response between them. Compare hit tests, bounds, outgoing calls and rendered evidence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed. Both pointer regressions failed against FS-228 and the keyboard case passed. All three now pass among 510 frontend tests. The 107 portable navigation tests passed. Windows release SHA-256 `51DEFF7090C2FCEBD6F3A9F6C08DF8FB138176F958969CAC5BE1ACFEC10374B8` matched all 193 previous navigation observations and seven fixture digests and passed eight recovery checks across four profiles.

On a 28,173-byte Spring log with 49 minutes and 49 patterns, select pattern 0, submit 00:44 on 1970-01-01, hold its reply, press the target center, deliver the reply and release at the same point. Use an injected file change for the 691×900 case. At 660×1500 test the frequency action, both next pages, second pattern, first peak, scale box and its label. Repeat timeline paging at 691×900 and frequency at 660×520 and 960×700.

Of ten paired WebView2 presses, eight shifted up by 21 px and six missed on FS-228. At 660×520 scroll anchoring masked the move by changing scrollY from 471 to 450. All ten now keep both target bounds and scroll position through the delayed reply. Each intended action fired once. Both page turns reached page 2, the peak selected 00:39, both scale targets toggled and the selected source matched pattern 1 or 39. Two subsequent presses near the lower edge of the locate button submitted once each. Resizing cleared the temporary height. The reservation can persist between actions until refocus, resize or form replacement.

A separate pair of Tab transfers at 660×520 moved from input to submit to first peak with no new reservation, scope change or extra read after a late file change. All 22 probe logs retained their digests and allowed exclusive locks after exit. These checks cover desktop interaction on small fixtures.

## Expected Files

Desktop minute locator, its styles, focused frontend tests and this task specification.

## Risks

A moving control can swallow activation. A stale reply could displace a newer selection. A leftover reservation could waste space after a resize or a keyboard action.

## Open Questions

None.

## Review Focus

Press and release ordering, reservation lifetime and measured size, keyboard behavior, scope ownership and bounded requests.

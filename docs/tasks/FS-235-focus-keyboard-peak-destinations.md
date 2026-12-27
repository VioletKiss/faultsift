# FS-235: Focus the minute reached from a keyboard peak jump

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

After activating a whole-file WARN, ERROR or pattern-count peak from the keyboard, let the investigator inspect the selected minute and use Right to enter the scoped list immediately.

## Context

FS-046 reveals the selected minute but leaves keyboard focus on the shortcut. In all twelve baseline jumps across three window sizes, Right stayed on the shortcut. Duplicating the row's navigation keys on the peak would still separate selection from keyboard focus. The manual time locator already hands focus to a confirmed row and supports delayed reads and retry.

## In Scope

Use the existing minute focus handoff for keyboard activation of the focused peak. Cover ready, repeated, loading and retry states. Keep pointer activation on the shortcut. Document the keyboard path.

## Out of Scope

Peak ranking, changing pointer focus, ordinary row selection, adding shortcuts, host or command changes, analysis, dependencies, large logs and releases.

## Dependencies

FS-046 and FS-087 timeline peaks, FS-077 scope navigation, FS-180 minute focus, FS-231 page confirmation and the verified FS-234 desktop.

## Technical Constraints

Identify a non-pointer activation of the focused control. Use the existing session, page, selection and focus guards. No listener, timeout, prefetch, extra read, retained page or progress change.

## Acceptance Criteria

- Keyboard activation reaches the visible selected row on either the current or another page. Right reaches the scoped list and Left returns. Held Enter must not toggle the selection or activate a retry.
- Repeating a peak in the same minute keeps the reader, sample and original evidence with no additional requests. Keep pointer focus and the existing row reveal on pointer activation.
- During a page read provide an interim heading and on a temporary failure reach retry. Respect later focus changes, deliberate scrolling, superseding jumps and obsolete results. A repeat while waiting must not reissue the read.

## Test Cases

Three series, first and repeated keyboard jumps, last row, retained hex evidence, pointer activation, held Enter, pending page and retry, competing jumps and leaving while loading.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs235-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs235-recovery-2
git diff --check
```

Compare the prior and candidate Windows builds in WebView2 using the FS-180 three-page log at 660×520, 691×520 and 691×650. Check trusted input, focus, row visibility, evidence and request counts. Exercise pointer, temporary failure and interrupted reads. Verify hashes, exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Seven focused cases failed on the prior implementation. The candidate passed 26 focused cases and all listed checks, including 529 frontend and 109 portable tests. The Windows release (`d140bad2f008f83a9d9ac1339704eaffd03ed9f5a773c338ebe825cf4d3dbded`) matched the 196 previous navigation observations and seven input hashes. Four recovery profiles passed eight checks.

Use the 6,784-byte FS-180 Spring log. Activate the WARN peak at 1970-01-01 00:15, select orders.Dispatch and switch to the last sample in hex. Repeat WARN, jump to ERROR at 6022-06-14 10:45 on the next page, then activate the pattern peak at that same minute. After each jump send repeated Enter and Right. Across three window sizes all twelve FS-234 jumps kept focus on the shortcut and Right stayed there. All twelve candidate jumps focused a visible selected row. Repeated Enter preserved scope, Right reached a pattern and Left returned to the minute. The last hex sample stayed intact on the repeated WARN jump. Moving focus to the scope control while a page was held kept it there on arrival. Both builds issued the same nine calls in each sequence.

At both 660×520 and 691×520, four mouse activations matched the previous focus, geometry and calls. Extra runs covered temporary failure and retry, repeated activation during loading, leaving and returning to the heading, scrolling away, Space and a superseded request. In the single column the initially checked absolute scroll offset changed from 375 to 768 as the timeline filled in above the reader. Comparing on-screen content confirmed that the pattern heading and first row stayed at 27 and 110 pixels from the window top. In two columns they also stayed fixed and the offset remained 229. Neither late response moved focus to the minute. All 26 comparison inputs retained their hashes and allowed exclusive locks. No large log runs.

Independent review identified two late scrolls. While waiting for ERROR, focus WARN without activating it and scroll to the pattern list. Alternatively, scroll there while retrying a failed peak page by keyboard. In both cases the first candidate shifted the first pattern down by 204 pixels at 660×520. The latter also moved focus back to the minute. Three new tests failed before the correction. Limiting pointer reveals to the activated control until blur and checking the heading on keyboard retries kept the list still in both layouts, including after refocusing the original shortcut. The final runs above include these cases.

## Expected Files

Desktop investigation, focused tests, keyboard guide and this specification.

## Risks

A late reply taking focus, reactivating the new row on a held key, losing evidence on an unchanged minute or changing pointer navigation.

## Open Questions

None.

## Review Focus

Input modality, focus ownership, page confirmation, repeated jumps, no extra reads and unaffected pointer actions.

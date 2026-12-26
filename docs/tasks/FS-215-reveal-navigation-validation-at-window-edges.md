# FS-215: Keep navigation errors in view with the focused field

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Show the validation reason alongside the field a user is correcting at a window edge.

## Context

At 660 × 520 on FS-214 the focused byte field occupied y=490–514, but submitting an invalid draft placed its linked error at y=552–567. Segment, timeline page and pattern page diagnostics can also appear entirely below the window. An accessible relationship alone does not expose the reason to a sighted user.

## In Scope

Use the shared desktop navigation input hook to reveal the associated validation alert after a rejected edit or invalid submit, including explicit repeats. Apply it to the page, segment, minute and byte fields. Preserve the current edit, selection, focus and evidence.

## Out of Scope

Asynchronous lookup states, non-validation alerts, changing accepted formats or limits, moving focus, ongoing scroll tracking, layout redesign, extra reads, IPC, dependencies and release work.

## Dependencies

Verified FS-214, FS-068 line-break validation, FS-096 sticky progress, FS-205 focus restoration, FS-207 overflow rejection and existing scroll clearance.

## Technical Constraints

Measure only on a validation attempt after layout, using the live focused input and its linked alert. Account for sticky replacement feedback. Keep both visible when space allows, allowing a small inset for the input outline. Give the active field priority if space is insufficient. Do not scroll for a visible pair, background edit, unrelated render, progress sample, accepted input, dismissal or ordinary manual browsing. No timers, observers or new global listeners.

## Acceptance Criteria

- After an invalid keyboard submit or rejected edit with the field at the bottom of a compact window, the whole diagnostic and field must be visible together when they fit. Respect the top reserved by an active scan. Repeating an invalid submission may reveal the hidden feedback again.
- Retain field identity, focus, draft, selection, error text and accessible association, current pattern, range and byte marker. No source calls, page requests or minute lookup for invalid input.
- Leave Escape reset, real navigation, independent replacement, focus transfer and existing scroll guards intact. Preserve the maintained desktop suite.

## Test Cases

All five fields. Invalid submit, paste and insertion rejection, repeated errors, already visible controls, manual scrolling, insufficient space, inactive fields, sticky banner and Escape reset.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs215-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs215-recovery-1
git diff --check
```

Compare small Windows fixtures at compact and split widths. Check viewport bounds, hit tests, retained elements, commands, input digests and exclusive access after exit. Replay navigation and recovery. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Both new focused tests failed on FS-214. The candidate passed all listed commands with 483 frontend tests, 100 portable checks, the locked production build, all 185 Windows navigation observations identical to FS-214 and eight recovery checks.

Four paired Windows runs used a 24,897-byte synthetic Spring file with 23 patterns and minutes. At widths of 660, 691 and 960 px and height 520 px, place each editable field near the lower edge when possible. Submit an invalid draft or insert an overlong value ending in a supplementary character. All four controls reproduced clipped errors in the segment, pattern page, timeline page and byte fields. The already visible minute pair stayed still. On the candidate, all twenty pairs were visible and hit-tested after validation, after manual scroll and resubmission and after another submission in place. At 660 px wide, the byte field moved from y=490–514 to y=439–463 and its alert from y=552–567 to y=501–516.

In the controlled replacement run a progress sample left deliberate scrolling alone. A fresh submit also respected the upper reserved area. Focus, selection, Escape reset, marker 5403, selected pattern and source were preserved with no evidence or lookup requests. All eight inputs retained their digests and passed exclusive locking after exit.

## Expected Files

Shared navigation input hook, desktop pager, byte and minute forms, focused frontend tests and this task.

## Risks

Displacing a field behind a banner, jumping on unrelated renders, overriding later user scroll, retrying a valid navigation or losing an edit.

## Open Questions

None.

## Review Focus

Explicit attempts only, current focus and diagnostic, bounded scroll movement, preserving keyboard and evidence state.

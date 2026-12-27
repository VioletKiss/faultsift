# FS-236: Continue scope navigation after a list loads

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let investigators who press Right or Left before a destination list is ready see the pending state and continue by pressing the same direction again after the read completes.

## Context

FS-077 deliberately focuses a stable return action instead of deferring a focus change. Repeated navigation currently ends there, even after arrival. At 660×520 the pattern return action ended at the window edge and the read error began 19 pixels below it. Automatically moving on arrival could override a newer action. Use the same local directions on the two existing controls and leave focus in place until explicit input.

## In Scope

Support Left toward the timeline and Right toward the scoped patterns on both scope links. Reuse mounted row destinations and advertise available directions. Reveal the fallback control with room for feedback. Update the keyboard guide and add focused tests.

## Out of Scope

New buttons, global shortcuts, deferred focus, automatic selection or retries, changes to list tab stops, reads, paging, analysis, dependencies, large logs or release work.

## Dependencies

FS-063 list traversal, FS-077 scope links, FS-193 minute guidance, FS-235 keyboard peak navigation and ADR 0008.

## Technical Constraints

Use only the current scoped rows, controls and existing focus guards. No waiting ticket, cache, timer, extra listener, request or retained result. Keep the 200 ms progress interval and evidence lifetimes.

## Acceptance Criteria

- From a selected minute or scoped pattern, early navigation reaches the opposite panel's return control. Show the control and the current read feedback in the supported compact and side-by-side cases. A subsequent success or failure must not move focus on its own.
- Once the destination is available, another fresh press of the same direction enters that list at the selected row or the first unselected pattern entry. The opposite direction goes back. Preserve the current selection, evidence, page and requests. Indicate the available local keys without changing the button names.
- Do not enter an empty, failed or still loading list. Keep manual retry and ordinary Enter and Space actions intact. Modified, composing and held keys must not activate a row or transfer focus. Leave whole-file mode and ordinary row behavior unchanged.

## Test Cases

Both directions, first and selected entries, empty and failed reads, pending and late replies, changes of focus, held keys, no extra commands and retained evidence.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs236-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs236-recovery-1
git diff --check
```

Compare Windows builds with the FS-180 fixture at 660×520, 691×520 and 691×650. Hold the real destination read, activate the scope shortcut, then release or fail the read. Inspect feedback, focus, selection and request sequences before and after fresh direction keys. Check hashes, exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- All listed commands passed on Windows. There were 530 frontend tests, 109 portable acceptance tests, 196 desktop checks and eight recovery checks. The navigation checks and seven input hashes matched FS-235. Six new cases initially failed against the previous implementation.
- Used the FS-180 Spring log (6,784 bytes, 48 minutes) with FS-235 and the new executable at all three sizes. Held successful host results for either list and released or rejected them. The previous build left focus on the return button on all six fresh presses after success. In the narrow pattern case the pending message started at y=539 in a 520 px window. With this change all 12 pending messages and six retry controls were visible. Focus stayed on the fallback on arrival. Six fresh presses entered the loaded list and six failures stayed on the control. The opposite direction returned to the other row in all 12 cases. Both builds made the same timeline and pattern reads.
- Checked Enter, Space and both directions on both controls with the first and last samples in hex at all three sizes. All 48 actions retained the selected pattern, sample, highlight, source element, scroll position (67 px for the first sample and zero for the short last sample) and request counts. Verified executable and input hashes and exclusive file locks after exit.

## Expected Files

Desktop investigation, interaction tests, keyboard guide and this specification.

## Risks

Turning a held key into a second action, reading a stale row ref, losing sight of the fallback, suggesting a missing destination or taking focus on a late response.

## Open Questions

None.

## Review Focus

Mounted row checks, fallback geometry, key guards, unchanged activation and request counts, no automatic focus transfer.

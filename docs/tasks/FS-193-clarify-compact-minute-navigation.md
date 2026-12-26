# FS-193: Explain compact minute navigation without assuming a second occurrence

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Tell users of the stacked layout how to move from a selected minute to its patterns and when they can follow a pattern to another minute.

## Context

The compact FS-137 hint currently promises a previous or next minute after choosing a pattern. A pattern may have only one active minute, including when it repeats within that minute. The previous and next actions then both report a boundary. The FS-077 shortcuts are only described in hover titles and shortcut metadata.

## In Scope

Update the compact hint in the existing space shared with the activity controls below the pager. Keep the selected timestamp. Describe Right on the selected minute, Left on a scoped pattern, and the condition for navigating to another minute.

## Out of Scope

Changing layout rules, adding new actions, shortcut behavior, detection of neighboring minutes before selection, backend or parser changes, new dependencies, large-file runs and release work.

## Dependencies

Verified FS-192. Maintain FS-050, FS-063, FS-077 and FS-137 behavior. Use the small FS-189 keyboard walkthrough as a two-pattern reference.

## Technical Constraints

No state, measurement code, new interaction targets, fetches or premature activity lookups. Do not imply that the pattern list has already loaded. Keep the scope links, visual order, tab order and the existing visibility breakpoint.

## Acceptance Criteria

- Show the existing timestamp and local direction-key guidance only in the existing compact selected-minute hint for a minute with patterns before pattern selection. Do not advertise a guaranteed neighbor or a change in selection on focus.
- Describe the minute count and conditional jump after choosing a pattern. Selecting a pattern replaces the hint with the existing controls. Clearing the minute removes the hint.
- Preserve navigation in both directions without a request or activation on focus alone. No displacement of the pattern row on first selection or overflow in the stacked layout.
- No offer in an empty scope or whole-file view. The compact cue stays hidden above the existing breakpoint.

## Test Cases

No selection, a minute with no groups, one occupied minute for a pattern, multiple active minutes, a selected scope with a pending pattern read, first selection, clearing and returning.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs193-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs193-recovery-1
git diff --check
```

Compare actual Windows WebView2 builds on synthetic input at widths 660, 690 and 691. Check visible text, focus, command counts, button availability, row geometry and a real jump. Require independent review and Windows, Ubuntu and frontend CI on the exact pushed commit.

## Local Evidence

All listed local checks passed after formatting. One focused test failed against FS-192. The final build passed 396 frontend tests and 94 portable tests. All 170 Windows navigation observations matched the baseline and eight recovery checks passed across four profiles.

The 299-byte LF walkthrough produced two patterns at 10:17. The old compact hint promised a jump, but orders.Queue had both directions disabled. The new hint states the condition. Selecting orders.Payment enabled the previous direction and stepping reached 10:03. Right during a delayed pattern read focused the return action, which retained focus on settlement. Moving between loaded rows with the arrow keys did not fetch anything.

Each build passed the expected 14 checkpoints apiece at 660, 690 and 691 pixels wide by 520 high. The hint retained its 105-pixel height in both stacked windows and was hidden at 691. No horizontal overflow or movement of the clicked pattern occurred. The same 11 commands were recorded in each run after the initial open. All six fixture hashes and exclusive post-exit locks passed.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Promising a jump for an isolated minute, implying a keyboard transfer activates a pattern, or moving the row between two clicks.

## Open Questions

None.

## Review Focus

Scope of the guidance, conditional availability, timing of reads and compact pointer and keyboard behavior.

# FS-056: Preserve keyboard focus when paging through original evidence

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADR: 0008

## Goal

Allow repeated keyboard navigation through original log pages without losing the active button or re-reading unrelated data.

## Context

The source navigation controls currently unmount on every source read. Keyboard users can lose their position after one step, even while following a long Java stack. Refocusing a new button after an asynchronous response risks interrupting the user's next action. Keep the navigation controls mounted and let the response update their availability. Keep old bytes and scope cues hidden during loading.

## In Scope

Stable controls for previous, next and return to the sample start, feedback at the file boundaries, targeted frontend tests and extended small Windows smoke coverage.

## Out of Scope

New keyboard shortcuts, prefetching, caching old pages, changing IPC or file access, changing source page sizes, progress cadence or parser behavior.

## Dependencies

FS-051 tail navigation, FS-052 minute context, FS-054 class links and FS-055 repeatable desktop smoke. Start from the verified FS-055 branch.

## Technical Constraints

Keep the current one-page query and evidence state per selection. Guard unavailable actions for mouse and keyboard. Maintain visible focus at endpoints and during loads. Do not move the viewport or focus back to controls the user has left. Preserve ordinary text selection, copy, and native scrolling.

## Acceptance Criteria

- Consecutive Enter activations on a ready direction button visit consecutive pages and keep that button focused, including at a file boundary. Returning to the sample start retains the return button and indicates its unavailable state.
- While loading or after a failed read, hide superseded evidence and prevent direction or return actions from issuing requests. A retry still targets the requested page. A current stale or expired result retires the session.
- Preserve hex state, selected sample, minute filter and activity on sequential moves. Switching samples or groups must not restore obsolete evidence or move focus back to an old control.
- Existing direct tail and exception-class actions retain their explicit source focus behavior. Buttons and source stay usable at 660 × 520.

## Test Cases

Deferred reads, repeated activation, exact file endpoints, single-page files, retry, replacing a pending read, changing focus during a read and real Windows keyboard use through consecutive pages.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
node --check docs/acceptance/desktop/navigation.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Run the Windows [navigation check](../acceptance/desktop/README.md) with at least two consecutive Enter activations on the same source control, followed by the existing class and hex checks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Expected Files

Desktop investigation, styles, frontend tests, quick navigation check and its guide, and this contract.

## Risks

Native disabled controls can drop focus. An aria-disabled button needs an explicit activation guard. Replacing long source text with a short loading message can shift the active control out of view.

## Open Questions

None.

## Review Focus

Real keyboard focus and viewport, no duplicate reads, byte fidelity, no late focus theft and regression coverage.

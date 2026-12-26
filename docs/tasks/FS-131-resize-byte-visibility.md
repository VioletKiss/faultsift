# FS-131: Keep the active byte visible across window resizing

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Continue inspecting the same hexadecimal byte when resizing the desktop window changes line wrapping and the position of the reader.

## Context

A 6,784-byte Spring fixture in FS-130 lost sight of byte 5284 when narrowing from 1050×680 to 660×520. Its top moved from 383 to 1815 px. Widening the compact window could also put the byte above the source viewport. The selection, address and focus were still correct. Keeping a fixed scroll offset cannot track the same byte through wrapping.

## In Scope

Reveal the previously visible marker in the focused source after a window resize clips it. Verify keyboard navigation, user scrolling, selection and cleanup.

## Out of Scope

Following arbitrary text across wraps, jumping on focus, resize handles, saved layout, changes to byte selection, commands, desktop permissions, scans, dependencies or large-log runs.

## Dependencies

FS-080 adjacent bytes, FS-114 reader entry, FS-115 hex reuse and verified FS-130 activity arrival.

## Technical Constraints

Limit work to the current marked source. Use bounded geometry checks without a timer, polling, new React state, per-byte nodes, rebuilding hex or new reads. Retire any subscription with its marker or reader. Keep the existing source and byte feedback.

## Acceptance Criteria

- Keep the same visible byte in the inner reader and window through narrowing, widening and height changes. Include the first and last byte, an interior position and repeated changes across the desktop layout breakpoint.
- Act only when the focused source's previously visible marker needs a reveal. Avoid moving a marker that still fits. Preserve deliberate scrolling away in either viewport, an active text selection, unrelated focus and unmarked readers.
- Preserve sample and byte identity, keyboard steps, selection metadata, exact source content, call sequence and late-activity handling. Do not use an old location after a sample, marker, mode or page change.

## Test Cases

Interior and boundary targets, compact, wide and short windows, ordinary steps after a resize, focus moves, text selection, a manually scrolled reader and window, return to text and removal of the source.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs131-nav-1
git diff --check
```

Compare the preceding Windows release build with the new executable using small synthetic logs, real WebView2 viewport changes, exact positions relative to both viewports, preserved evidence, user input and request counts. Replay late activity settlement. Require independent review and full-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, with 226 frontend tests, 41 portable driver tests and 113 Windows navigation checkpoints. Three focused resize cases failed on the preceding code and all nine focused cases passed with the change.

With a 6,784-byte Spring log and 48 occupied minutes, locate bytes 1955, 5284 and 6783 in the first sample's source page. Resize between 660×520, 691×520, 1050×680 and 1280×800, including height-only changes. Of 42 changes requiring marker visibility, 38 clipped the marker on FS-130 and none on the new build. The two builds retained the same source and sample hashes, byte and selection metadata, two arrow steps and two requests during the reader exercise. Nine separate control cases matched the previous geometry within one pixel, including full and partial scrolling away, loss of focus, real mouse and DOM selections, an already visible marker and text mode.

In a separate WebView2 run, moved 80 bytes with Right and made 82 incremental size changes. All checked markers remained visible. The count of window listeners for scroll and resize increased by one each while marked and returned to baseline after changing sample, returning to text and switching patterns. Replayed all 29 late-activity checks with the same 105 calls.

## Expected Files

Desktop investigation view, focused tests and this task.

## Risks

Undoing a manual scroll, racing the browser's own anchoring, moving focus, retaining old elements, triggering layout work on unrelated pages or pulling a selection out of view.

## Open Questions

None.

## Review Focus

Visibility ownership before resizing, current focus and selection, lifecycle and cleanup, realistic reflow and absence of new reads.

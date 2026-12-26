# FS-153: Keep the inspected class or header edge visible on resize

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the start or end of the selected exception class, Logger or message in view as the original source wraps in a resized window.

## Context

In FS-152, returning from Last to the end of the first primary class showed the final character at y 657–672 in a 1050×680 window. Resizing to 660×520 placed it at y 1443–1458 while the original reader still had focus. Both the window and the source can move away from the target. A fixed pixel scroll position cannot preserve a wrapped edge. Following the full token would miss a clipped endpoint when some of a long token remains visible.

## In Scope

Follow the edge of the current first-sample annotation after an explicit class or header jump. Use the existing reader and resize behavior. Exercise both local and loaded destinations and their lifecycle.

## Out of Scope

Following ordinary browsing, arbitrary text, sample navigation, changing byte tracking, new controls, layout or IPC changes, new dependencies, file processing, large-log measurements or release work.

## Dependencies

FS-069, FS-104 and FS-108 representative jumps, FS-117 focus ownership, FS-131 and FS-134 resize handling and verified FS-152.

## Technical Constraints

Work on a single current-page annotation. Use bounded geometry checks and the existing focus, scroll and selection guards. Avoid measuring every token, storing evidence, rebuilding source content, additional reads, timers or polling. Retire listeners when the target is replaced, the reader loses focus, its content changes or the component unmounts.

## Acceptance Criteria

- After an explicit first-sample jump, keep the requested primary, deepest cause, Logger or message edge visible inside both viewports across narrowing and widening, including text and hex, single-page and split classes and transitions across the compact layout breakpoint. Respect any reserved space for the sticky banner.
- Leave the scroll position alone when the edge still fits, was already scrolled partly or fully away, the user has selected text or the reader has lost focus. A new focus entry must not resurrect an old jump. A response with no focus ownership must not install tracking.
- Keep sample, scope, source bytes, focus, previous byte marker semantics and request sequence intact. Do not follow a retired page, sample, mode or annotation. Maintain existing byte and navigation coverage.

## Test Cases

Wrapped starts and ends, source and outer scrolling, heights and widths, long exception names, split causes, multibyte header, text and hex, Last to First within another minute, other focus, selections, supersession, late replies and cleanup.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs153-nav-1
git diff --check
```

Compare Windows builds on small synthetic logs, measuring the requested character or hex pair in both viewports, actual source and request counts. Replay the active byte resize checks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed on Windows, with 279 frontend tests, 53 portable driver tests and 136 navigation checkpoints. The first two positive class resize cases failed on the previous rendering. The active byte comparison passed 77 checkpoints with 59 active positions and two requests.

- A 61,895-byte Spring Boot Modern fixture had two minutes and a header decoy. The primary occupies [3138, 6138), the deepest cause [8533, 28601). From Last in the second minute, enter First via each class edge in text and hex with Enter and mouse input. Compare 1050×680 with 660×520 and 1280×800 with 691×520, starting from both ends. All 32 starting points were visible. On the first resize 31 went out of sight on FS-152, with 16 out of sight on return. The new build kept all 96 positions visible. Both builds had identical source bytes, selected ranges, focus, scope, 1 / 2 count and 67 calls, including 65 source pages. The initial local driver needed a missing resize helper and a correction for the neighbor query in minute scope.
- A 7,592-byte Logback input with multibyte field edges reproduced clipping at 70 of 88 active positions. None clipped after the change. All 28 control measurements matched the previous build within one pixel, including deliberate inner and outer scrolling, a partly visible edge, selection, blur, re-entry and a resize that already fit. Both runs used two calls.
- All 32 listener checks passed. Twelve alternating jumps and resizes kept exactly one additional window scroll and resize listener. Blurring, re-entering without a jump, changing mode or pattern and retiring the reader restored the original counts.

## Expected Files

Desktop investigation view, focused frontend tests and this task.

## Risks

Following the opposite edge, losing keyboard ownership, scrolling past an active selection, adding listeners on every action or resize and retaining an obsolete reader.

## Open Questions

None.

## Review Focus

Edge geometry, manual scrolling, ownership and teardown, correct evidence and absence of additional work on unrelated reads.

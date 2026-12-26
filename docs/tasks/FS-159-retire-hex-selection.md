# FS-159: Retire a native hex selection when returning to text

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Return to the original text without creating an unintended text selection that can block Escape or turn the next mode change into a byte jump.

## Context

WebView2 can retain a native range across annotated nodes when React replaces hexadecimal pairs with text. Selecting parts of a logger and message then switching back on FS-158 selected different text and a second activation confirmed byte 37. Ignoring Escape's native selection guard would leave that wrong destination intact. Clearing document selection indiscriminately would also erase unrelated selections.

## In Scope

Retire a noncollapsed selection wholly owned by the current hex pane at the explicit switch to text. Check native copying, immediate keyboard return and a second mode change.

## Out of Scope

Mapping selections from hex to text, new shortcuts, clipboard access, other reader actions, paging, persistence, data or analysis changes, permissions and dependencies.

## Dependencies

FS-080 byte keys, FS-099 text reveal, FS-101 and FS-109 text selection, FS-111 Escape and the FS-158 navigation smoke test.

## Technical Constraints

Use the mounted pane and current single native range synchronously before replacing its contents. No selection tracking, extra decoding, source reads, additional markup, timers or listeners. Keep the existing bounded evidence page and decimal offsets.

## Acceptance Criteria

- Until explicit mode change, preserve hex selection and native copy. Respect the selection guard for Escape and arrows.
- On returning to text from a marked or unmarked hex page with an internal selection, keep exact text and annotations and clear stale selection and byte feedback. Preserve the current mode button focus and confirmed-byte text reveal.
- Escape on that button can now return to the selected pattern. An immediate ordinary switch back to hex has no target or range. A fresh text selection still locates its exact original bytes.
- Leave collapsed, external and cross-boundary selections to the browser. Preserve the existing sample and page without issuing another command.

## Test Cases

Forward and backward ranges across annotations, partial pairs, one span, the entire pane, a confirmed marker, selection outside or extending beyond the pane, copying, fresh text selection and repeated switches.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs159-nav-1
git diff --check
```

Compare previous and updated Windows WebView2 builds with a small synthetic log, keyboard and pointer activation, compact and wide layouts, exact text, selection state, focus, marker and command counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Both new cross-annotation cases failed on FS-158 and passed after the change. All listed commands passed, including 302 frontend tests, 60 driver tests, both builds and 144 Windows navigation checks.
- In WebView2 at 660×520 and 1280×768, use the same 7,204-byte Logback fixture as FS-158. With no target or byte 2 confirmed, drag from within the logger to within the message in hex or in reverse, click the mode button and press Escape, press Enter or click again. On FS-158 all 24 drags left a selection. The hex character interval [130, 176) turned into [37, 53) in text. All eight Escapes stayed on the button and the other 16 activations incorrectly confirmed byte 37. The new build passed all 24 drags and 12 unselected controls with no stale selection, missed return or false marker.
- A separate 80-case comparison used programmatic ranges and native keyboard or pointer activation. The 48 retained internal selections fell to zero. All 16 external selections were preserved. Both comparisons matched initial conditions across builds, made no additional commands and released unchanged files.

## Expected Files

Desktop investigation reader, frontend tests and this task.

## Risks

Erasing unrelated copy selections, changing ordinary text selection behavior, blocking Escape or silently confirming a different selection after a mode change.

## Open Questions

None.

## Review Focus

Range ownership before DOM changes, native selection lifetime, continuity of keyboard focus, real WebView2 behavior and absence of extra reads.

# FS-196: Inspect clipped scan filenames from the keyboard

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let keyboard users verify the full pending basename before deciding whether to cancel, including when the distinguishing suffix is outside the visible progress label.

## Context

FS-097 and FS-195 retain an isolated, annotated basename in the scan banner. At 660 × 520 a long pending name can show little beyond its annotation. The native tooltip requires a pointer. Expanding the banner would move the previous investigation and a floating overlay could obscure the byte being reviewed. Use the existing single-line label as a local horizontal reading surface when clipped.

## In Scope

Initial and replacement progress, keyboard inspection of the displayed name, focus and scroll ownership during cancellation and terminal transitions, desktop tests and small native probes.

## Out of Scope

Changing native paths or selection, formatting, scan or cancellation commands, polling, global shortcuts, new dialogs, reader navigation, dependencies, permissions, large scans and release work.

## Dependencies

Verified FS-195. Preserve FS-042 progress, FS-074 file focus, FS-096 and FS-097 progress visibility and identity, FS-116 and subsequent retained evidence handling and FS-195 annotations.

## Technical Constraints

Keep one label with the same text, tooltip and bidirectional isolation. Use the current basename only. Scope any observation to the current label and its layout. No per-sample measurement loop, new timer, global listener, file access or IPC. Keep serial 200 ms polling and request retirement intact. Do not focus the name automatically or resize the banner.

## Acceptance Criteria

- When the name overflows, Shift+Tab from Cancel reaches it with a visible focus cue. Unmodified left and right keys reveal overlapping sections horizontally. Home and End reach the logical beginning and end, including right-to-left text. Do not take modified or composing keys. Leaving the label restores its starting position. Tab reaches enabled Cancel directly.
- A fitting name needs no additional Tab stop. Respond to layout or phase changes without remounting the label, taking focus or resetting an inspection on every sample. Preserve the complete tooltip, exact counts, accessible status and visible controls.
- Keep the previous reader and its marker in place during inspection. Maintain retry and origin restoration when the user stays in the banner. Respect later focus in the original investigation. Success, failure and cancellation retire the current name. No effects from older opens on a subsequent request.

## Test Cases

Short, long and very similar annotated basenames, RTL text, compact and wide layouts, resize while focused, changing counts and phases, retry during cancellation, registration from a retained reader, retirement with the label focused and a new open.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs196-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs196-recovery-1
git diff --check
```

Compare isolated Windows builds with small synthetic evidence and controlled scans at 660 × 520 and 691 × 650. Check real keyboard travel and horizontal endpoints, exact text and tooltip, cancellation, retained source geometry, lifecycle and the 959/960 pixel layout boundary. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands above passed on Windows. The three new frontend cases failed on FS-195 and passed in the full 419-test suite. All 94 portable driver tests, 170 desktop navigation checks and eight recovery checks passed. The navigation records matched FS-195 exactly.

The previous WebView2 build offered no keyboard access to a 990-pixel name clipped to 369 pixels during replacement at 660 × 520. It also skipped the name at 691 × 650. An intermediate implementation allowed native Shift+Tab inside the sticky banner and moved the byte marker down by 279 pixels. Focus transfer without document scrolling is now limited to the two internal Tab directions during replacement.

Controlled progress with a real retained 38,543-byte fixture passed 129 observations across 660 × 520, 691 × 650, 959 × 650 and 960 × 700 windows. The reader scroll offsets and byte 5403 screen coordinates held through left-to-right and right-to-left inspection, count changes, cancellation failure and finalization. A focused name also changed from clipped to fitting and back across a resize. Two additional runs checked visible text ranges and hit testing for matching long prefixes ending in west-01.log and west-02.log. Both suffixes were fully visible after End at compact and wide sizes. The eight comparison and verification fixtures passed digest and post-exit exclusive access checks. These small probes do not measure large-file performance.

## Expected Files

- apps/desktop/src/OpenProgress.tsx
- apps/desktop/src/App.tsx as needed for focus ownership
- apps/desktop/src/App.css
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Scrolling the document while revealing a suffix, stealing focus from a deliberate reader action, resetting inspection after a sample, leaving an obsolete observer, losing the RTL end or obscuring the byte of interest.

## Open Questions

None.

## Review Focus

Native keyboard behavior, overflow and resize handling, full name semantics, exact retained readout and focus, request lifetime and bounded work.

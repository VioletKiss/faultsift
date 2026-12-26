# FS-144: Keep exception hints readable beside scoped counts

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the distinguishing primary exception and its shared cause readable in a narrow results column when minute and global counts need more space.

## Context

In a 691×520 window the pattern row remained focused and fully in the list, but the count pair 1,234 / 5,678 left the cause 42 pixels short of its text width. Even 11 / 123 clipped the end of SocketTimeoutException. The last letters of a short distinguishing primary can disappear too. Permitting counts to wrap below the preview only after losing half the available space does not protect these hints.

## In Scope

Adjust space allocation for pattern buttons with a primary and a cause. Test both exception roles, large counts, warning text and keyboard navigation.

## Out of Scope

Changing hint content or qualification, eliminating ellipses for arbitrarily long labels, changing count values, the list height or page size, adding measurements to React, extra queries, dependencies, large-log testing or release work.

## Dependencies

FS-106 exception roles, FS-134 row focus, FS-139 count wrapping, FS-141 encoding warnings and verified FS-143 desktop smoke.

## Technical Constraints

Keep both counts aligned to the right and their digits intact. Use the existing CSS wrapping layout. Preserve rows with no secondary exception label.

## Acceptance Criteria

- At widths 660, 691, 840 and 1050 display the complete shared SocketTimeoutException cue and the api, db, io and web DispatchException hints for selected minute counts up to 1,234 / 5,678. Keep the full class titles and accessible names.
- Keep logger and message origins and invalid-byte notices readable. Counts may move below the preview when space is tight. No horizontal overflow or clipping of the focused row in the result list and window. Preserve the original ellipsis policy for long preview text.
- Preserve End, Up, Home, Tab entry, scope, selected evidence and the current request sequence. Retain the existing navigation checkpoints.

## Test Cases

Use Logback wrappers with the same logger, message and cause in two minutes. Include direction controls, invalid UTF-8, truncated headers, small counts, long decimal display values and wide and compact layouts.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs144-nav-1
git diff --check
```

Compare actual WebView2 results with FS-143 using repeated events. Check row, text, focus and list geometry and underlying counts. Exercise extreme displayed values separately without treating them as file-size measurements. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed with 262 frontend tests, 49 portable driver tests and 129 Windows navigation checkpoints. The frontend test checks names, selection and keyboard behavior. Layout was measured separately on Windows.

A 6,020,579-byte Logback input produced 6,259 events. Four distinct wrappers shared a cause, logger and message. Each header had direction controls, invalid bytes and truncation in both fields. At 691×520 the pairs 11 / 123, 123 / 456 and 1,234 / 5,678 previously clipped the cause by 4, 12 and 42 pixels. The last also clipped web.DispatchException by two pixels. All now fit. The three rows used 200, 216 and 216 pixels of the 265-pixel list. Across 660×520, 691×520, 840×520 and 1050×680 all 32 keyboard destinations retained the visible focus ring, expected warnings, counts, single Tab stop and both hints. Requests and pattern results matched FS-143 with no source reads during arrow navigation.

A separate eight-event input did not reproduce clipping. The initial diagnostic expected clipping and failed that expectation. Rechecking its saved measurements for visibility and comparing them with the new build passed all 32 destinations. Another 42 layouts at six widths exercised simulated count pairs and offsets up to the unsigned 64-bit limit. The labels and digits fit without horizontal overflow.

## Expected Files

Desktop CSS and frontend tests, plus this contract.

## Risks

Hiding distinguishing suffixes, clipping counts or warnings, making a focused row taller than the viewport or changing the keyboard path.

## Open Questions

None.

## Review Focus

Narrow columns, genuine count pairs, focus visibility and bounded presentation.

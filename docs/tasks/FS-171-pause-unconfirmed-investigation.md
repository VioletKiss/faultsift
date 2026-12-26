# FS-171: Pause the previous investigation during open confirmation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep unverified evidence out of view and prevent interaction with a possibly retired session until the host has reconciled an interrupted replacement.

## Context

A normal replacement keeps the current reader usable. Once the open reply is lost the host might already have switched. With a delayed recover_open, using Next on the still-visible previous reader issued source_page for the previous ID and could show an expiry alert alongside the confirmation status. Unmounting the reader on every ambiguous reply would discard local state and require new reads on a negative confirmation. Preserve its layout and lifetime but hide it and suspend input only for this interval.

## In Scope

The confirmation phase with an existing desktop investigation, including an already invalid or empty file. Hand focus to the confirmation status. Check visibility, interaction, late outstanding requests, preserved state on non-publication and normal focus on completion.

## Out of Scope

Normal replacement scanning and cancellation, new commands, identity changes, timeouts, explicit close recovery, additional probes in released acceptance scripts, new navigation, backend work, dependencies or permissions.

## Dependencies

ADR-0008 and FS-044 invalidation, FS-074 focus, FS-096 replacement progress, FS-103 expiry, FS-116 retained evidence, FS-166 interrupted opens, FS-169 manual confirmation and FS-170 release.

## Technical Constraints

Keep the keyed component, source node and scroll geometry. Use native inertness and hide the whole workbench without collapsing it. No new timer, event interception layer, reads, polling, validation or duplicate evidence. Preserve 200 ms sampling outside confirmation. Retain all current reply guards. Pending reads may finish, but must not display a result, alert or usable focus target under the confirmation status.

## Acceptance Criteria

- A registered replacement still permits reading and navigation until a transport failure initiates confirmation. Then retire progress and cancellation and hide the entire prior investigation from sight, hit testing, focus and assistive navigation. Keep file actions guarded. Focus the visible non-tabbable confirmation status without scrolling back to the toolbar. Do not let held keys or pointer clicks issue an old query during the pause.
- On null restore the same valid reader, selected evidence, marker, draft and internal scroll with the usual failure banner and explicit return. Do not refetch. If a current outstanding read invalidated the old investigation, show its recovery state instead. Never revive stale content.
- Confirmed publication uses the new session and focuses its own title. A failed confirmation retires the old investigation, preserving the existing manual retry or release-only behavior. Leave first open, normal rejection, cancellation and close behavior intact.
- Check compact and wide native desktop windows. Repeated interaction during a delayed confirmation cannot reach evidence or start a second file action. No diagnostics or file paths in the confirmation.

## Test Cases

Regular reading while scanning, delayed success and non-publication, terminal failure of a pending read, prior empty or expired view, failed confirmation, changed publication, late progress, held keys, pointer and explicit return.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs171-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs171-recovery-1
git diff --check
```

Compare FS-170 to the new Windows executable on small synthetic fixtures. Delay a real confirmation after losing an open reply. Attempt a page action, then release confirmation. Drop the start instead to test preserved evidence and no additional reads. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed on Windows, including 362 frontend tests and 78 portable navigation tests. Five assertions in the eight focused cases failed against the previous UI. All eight cases passed after the fix. The final executable had SHA-256 `3262cbca1ba29a65358623095ad8e2a8de86c88a6feb07b0e59b9583232cf41d`. The 154 native navigation checks matched FS-170 with all six fixture digests unchanged. The eight recovery checks passed across four profiles.

For local WebView2 comparisons at 660 x 520 and 1280 x 768, extend the 7,204-byte break fixture with 280 lines of two spaces, context and LF. Open in Logback, mark byte 5403, set the draft to 307 and focus Next. Use Ctrl+O and select a 76-byte replacement. Discard the successful open response and hold the real confirmation response. On FS-170 at both sizes a native pointer click on Next sent source_page for session 1. Rust had already published session 2. The sessionExpired alert and confirmation status appeared together.

Seven runs passed on the new build. In both sizes, check publication as above and separately drop open_log before delivery to confirm non-publication. The visible status took focus with the window still scrolled. The old workbench remained mounted but hidden and inert. Attempted focus, Enter, a click at the previous button location, Ctrl+O and Tab reached no old control or additional command. Publication revealed only session 2 and its exact evidence. Non-publication retained the same reader, marker, draft and 4,616 or 2,236 pixel internal scroll without a read. After explicit return, paging worked on session 1. One compact run also dropped the confirmation response and recovered through manual confirmation. Two additional runs checked repeated Enter and WebView accessibility names. Old evidence and navigation disappeared during confirmation and the appropriate content returned afterwards. All nine pairs of input digests and 18 post-exit exclusive locks matched expectations. Late read invalidation used deferred frontend tests. No large-log run. Generated data stayed under target.

## Expected Files

Desktop shell, investigation view, styles, frontend tests and this task.

## Risks

Unintended focus transfer, stale accessibility tree, loss of scroll or selection, conflicting recovery messages, extra commands or exposing evidence after an invalidation.

## Open Questions

None.

## Review Focus

The precise phase boundary, real keyboard and pointer behavior, hidden late replies, recovery ordering, retained state and exact IPC counts.

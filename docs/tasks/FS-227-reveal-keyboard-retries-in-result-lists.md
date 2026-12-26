# FS-227: Reveal keyboard retries in result lists

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Show the user where keyboard focus is parked while retrying a timeline or pattern page.

## Context

After a transient failure the Retry button can be visible while the panel heading sits above the window or behind replacement progress. On FS-226 in a 691 × 520 window all eight measured retry waits hid the focused heading and four clipped the loading status. Numeric jumps already revealed the heading in that comparison. Apply the keyboard handoff from arrow paging to explicit retries without shifting a mouse user's reading position.

## In Scope

Keyboard activation of the existing timeline and pattern Retry buttons, including another failure. Preserve pointer handling, page identity, loading status, late response guards and destinations.

## Out of Scope

New controls or shortcuts, automatic retries, query order, profile or session changes, other panels and their retry actions, numeric jump behavior, IPC, dependency changes, release or performance work.

## Dependencies

Verified FS-226, FS-089 recovery destinations, FS-124 direct jump retry, FS-096 sticky replacement progress and FS-223 keyboard page turns.

## Technical Constraints

Use the existing focus and reveal mechanism at activation only. No focus loop, timer, event listener, layout polling, new result state or duplicate reads. Preserve 200 ms sampling.

## Acceptance Criteria

- With a visible Retry button and a clipped heading, a keyboard retry in either panel shows the focused heading with its outline and the complete loading notice, including below sticky scan progress. A visible heading stays in place when no adjustment is needed.
- A further failure returns to Retry. A direct page retry restores the appropriate result entry on success. Preserve arrow and highest-frequency destinations, moved focus, repeated Enter protection and current requests.
- Pointer retries keep their existing scrolling behavior. Keep the source reader and other retry actions unchanged. No extra activation or horizontal overflow.

## Test Cases

Both result lists, repeated failure, success and deliberate focus changes, keyboard and pointer, page jumps and retries in compact or side-by-side windows with and without replacement progress.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs227-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs227-recovery-1
git diff --check
```

Compare the previous and candidate Windows executables with a 49-minute, 49-pattern synthetic file. Hold real page responses, substitute temporary failures twice and release the last response. Measure the pending heading, status, focus ring, final row and request sequence. Check hashes, post-exit locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Six strengthened frontend cases failed against FS-226 and passed after the change. All listed commands passed, including 503 frontend tests and 107 portable tests. Windows build SHA-256 `1CAC67A289570E16BE8D18A8EAD97B3F90DD0B8B651914A11C2CE1A3F045FA6D` preserved all 193 navigation observations and seven fixture digests. The eight recovery checks passed across four profiles.

Seven Windows comparisons used the same 27,939-byte fixture and 520 px window height. Jump to page 2 then page 1 in each panel. Hold each real page response, replace the first two with retryable failures and release the third on the second manual retry. Check Enter while waiting, repeated failure, focus on the first result and exact page requests.

At widths 660, 691 and 960 px, including two keyboard runs under controlled sticky progress, 24 of 40 focused headings and eight status boxes were clipped or obscured on FS-226. On the candidate all 40 were visible with room for the outline. The 691 px pattern heading moved from y=−59…−39 to y=6…26 and the loading box from y=−6…43 to y=59…108. Numeric jump waits already showed the heading in all 20 keyboard cases.

An already visible keyboard run and 16 pointer retries kept the same scroll positions as before. The pointer comparisons still included four clipped status boxes near the top edge. No pointer scroll correction was added. Result rows, ranges, focus destinations and request sequences matched the baseline. All fourteen inputs retained their digests and allowed exclusive locks after exit. No large files were used.

## Expected Files

- apps/desktop/src/Investigation.tsx
- apps/desktop/src/App.test.tsx
- This task spec

## Risks

Moving the pointer target, forcing a delayed response back into view, overriding the retry destination, misclassifying another panel's action or triggering a second request.

## Open Questions

None.

## Review Focus

Native activation, geometry during the wait, focus ownership on settlement and unchanged page and source behavior.

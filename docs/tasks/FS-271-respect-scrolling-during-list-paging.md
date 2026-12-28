# FS-271: Respect scrolling during list paging

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let the investigator keep reading elsewhere when a timeline or pattern page arrives after they scrolled away.

## Context

FS-247 handles leaving the heading and returning to it. A scroll can leave focus there, letting completion pull the window back to an arrow, range or retry. A final visibility check alone would discard a pointer turn started with an offscreen heading. Reuse the visibility comparison from FS-265 for each explicit pager attempt, keeping the destination available for recovery.

## In Scope

Focus transfers from both list pagers after arrow turns, page number errors and manual retries. Use the existing visible portion of the window, including replacement progress.

## Out of Scope

Reader navigation, implicit selection returns, changing minute or highest-frequency behavior, data or IPC changes, native scroll anchoring, dependencies, large-log runs and releases.

## Dependencies

FS-076 directional recovery, FS-223 and FS-228 loading behavior, FS-247 heading re-entry, FS-250 retry key handling, FS-265 frequency jumps and verified FS-270.

## Technical Constraints

Use the existing pending turn and heading. Keep the current waiting layout and 200 ms progress cadence. No scroll listeners, timers, extra requests, retained pages or new React state.

## Acceptance Criteria

- If the heading was visible during the wait and is fully outside the viewport or behind replacement progress at delivery, leave focus on it without requesting a window reveal. Still show the requested rows or the failure. Clean up temporary height and waiting styles.
- Protect Next and Previous including an edge result, a failed page number jump and manual retries. After a failure, a fresh retry may transfer focus again, including to the original direction. Do not lose the direction when suppressing a late failure.
- Keep normal transfers with a partially visible heading or one that was already offscreen when the wait started. Preserve focus departure, ordinary key repeat, stale handling, minute and frequency jumps and request counts.

## Test Cases

Both lists, success and failure, initial and retried turns, page number errors, sticky coverage, partial exposure, hidden start and deliberate recovery.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs271-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs271-recovery-1
git diff --check
```

Compare two Windows builds with the same 49-minute Spring fixture. Delay real timeline and pattern replies, scroll without moving focus and inspect action targets, scroll calls, selection, page ranges and cleanup. Include keyboard, pointer and simulated replacement progress. Confirm query sequences, executable identities, input digests and exclusive locks. Require independent review and exact-commit CI.

## Local Evidence

All listed commands passed, including 667 frontend tests, 127 portable driver checks, the release build, 209 Windows navigation observations identical to FS-270 and eight recovery checks. The previous implementation failed nine of the twelve new focus cases. All twelve now pass, including page number errors and manual recovery.

Compared FS-270 (7500e55b) with FS-271 (77e2bb09) on the same 27,939-byte Spring file in six Windows pairs. Use 660, 691 and 960 pixels wide, keyboard and pointer, and simulated replacement at each width in one input mode. Height was 520 except for 960 with progress and pointer at 570. For that combination the initial 520 setup could not hit Next and at 680 the brief retry layout could not scroll far enough. After one compact pointer retry started under the banner, position the visible retry farther below the banner before the click on both builds. Use only comparisons with the starting and waiting geometry confirmed.

Hold each real page and scroll the focused heading eight pixels beyond the visible edge. FS-270 moved focus and requested a reveal in all 48 cases, changing window scroll in ten by up to 316 pixels. FS-271 kept heading focus and window scroll in all 24 successes and 24 failures without a reveal. Both builds retained the same transfers on 24 two-pixel exposures, twelve uninterrupted retries and six pointer actions starting offscreen. Matched the first rows, page ranges, cleanup and all 90 page requests per build. All twelve comparison inputs and sixteen navigation inputs passed hash and exclusive lock checks.

## Expected Files

Desktop Investigation, App tests and this task.

## Risks

Losing the original direction after a late error, disabling a legitimate pointer action or leaking reserved height.

## Open Questions

None.

## Review Focus

Visibility at both stages of each attempt, recovery state, edge controls, unchanged frequency and minute behavior, no added reads.

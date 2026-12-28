# FS-273: Respect scrolling away from source reads

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the user at the timeline or pattern list after they scroll back there during a source read.

## Context

FS-117 retires a jump on blur. Scrolling alone leaves focus on the reader heading or pager. Completion can focus a marker or a retry and can also scroll a focused pager back into the window. Checking just heading visibility would suppress jumps made from controls many screens below that heading. Check departure from the whole evidence panel while a read is pending.

## In Scope

Guard automatic window reveals and focus transfers on a pending original source jump, manual retry or ordinary page turn. Preserve the internal reader position independently.

## Out of Scope

Suppressing transfers while any part of the panel remains visible, changing same-page actions or focus re-entry, native layout and anchoring, changing evidence requests or retry eligibility, dependencies, large files and releases.

## Dependencies

FS-056 page controls, FS-075 retry, FS-117 re-entry, FS-219 loading layout, FS-244 failure visibility and verified FS-272.

## Technical Constraints

Use the current read lifetime, scroll position and panel geometry. Keep the existing focus and target guards. No listeners, timers, retained pages, extra IPC or new React state. Preserve the 200 ms opening interval.

## Acceptance Criteria

- When the user scrolls up and the evidence panel is entirely below the window on delivery, keep focus and avoid a window reveal on both success and failure. Cover jumps, retry and previous or next. Remove loading state and reserved space.
- Keep the requested evidence and mode, internal marker positioning and page alignment. Preserve the exact failed destination for a new retry. Heading shortcuts and a fresh retry can still reach the loaded target or failure without extra reads.
- Preserve uninterrupted transfers even when the heading starts far above the initiating control. Keep partial panel visibility, local navigation, supersession, focus departure and re-entry, sample and session behavior intact.

## Test Cases

Delayed absolute byte, failed jump, repeated and successful retries, ordinary next and previous, hidden panel and partial exposure, visible controls, status, heading shortcut, exact queries and placement.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs273-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs273-recovery-1
git diff --check
```

Hold real Windows source replies on a small Spring fixture and scroll the evidence panel below the viewport. Compare focus, geometry, automatic reveals, original bytes, marker, retry and paging calls with FS-272. Include replacement progress. Verify executable identities, input hashes and exclusive access, independent review and exact-commit CI.

## Local Evidence

All listed commands passed. Four of the original six focused cases failed before the fix. All six now pass, including the added page retry assertions. The final suite passed 680 frontend tests, 127 portable checks, 209 Windows navigation observations identical to FS-272 and eight recovery checks. All sixteen navigation inputs matched and could be locked exclusively.

Compared FS-272 (69c02cc5) and FS-273 (61f1c83c) on a 49,320-byte Spring file in six Windows pairs at 660, 691 and 960 by 520, with and without simulated replacement progress. Hold the real response and scroll the evidence panel eight pixels below the viewport. Exercise byte 10001, Previous, a failed Next and manual retry, then byte 256 with two failures and recovery. FS-272 pulled the window back by 507 to 1010 pixels in all 42 deliveries. FS-273 kept the same focused heading or pager, with no window scroll or reveal call in any of the 42.

Check 30 explicit heading shortcuts, twelve partial exposures and twelve uninterrupted transfers. Each reached its expected control or evidence. The two builds matched all twelve source requests per run, including exact retries. Verified the entire displayed hex page, marker byte and position within the reader, Previous alignment at the end, Next recovery at the start, retired busy state, unchanged sample and pattern, executable identities, twelve input hashes and exclusive locks.

## Expected Files

Desktop investigation, App tests and this task.

## Risks

Mistaking an offscreen heading for departure, losing the exact retry or positioning a new read using a previous scroll.

## Open Questions

None.

## Review Focus

Per-read scroll baseline, window versus inner scrolling, retry ownership and request identity.

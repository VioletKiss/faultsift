# FS-081: Show spacing between active minutes of a pattern

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Tell whether a pattern recurs in the next minute or much later before leaving the selected evidence.

## Context

FS-050 skips all minutes without the selected pattern. Adjacent buttons look the same across a dense burst and a multi-day gap. Tooltips alone require a pointer and time arithmetic. Show the distance between bucket starts on the same time axis as the selected minute. The result describes minute positions, not exact event times or an interval without other activity.

## In Scope

Present the exact earlier and later distances and endpoints next to the existing pattern minute controls. Keep their destination time and axis accessible. Test sparse UTC and local civil times and narrow desktop layouts.

## Out of Scope

New timeline analysis, extra queries or log passes, estimated event intervals, clock conversion, anomaly scores, dense timelines, new shortcuts or changed navigation.

## Dependencies

Continue verified FS-080. Preserve FS-050 scoped navigation, FS-063 list interaction, FS-065 double-click to source and FS-077 scope links.

## Technical Constraints

Only format the two already returned pattern_neighbors targets relative to the selected bucket. Use their integral minute coordinates. Do not add callbacks to timers, subscriptions, cached results, IPC fields or dependencies.

## Acceptance Criteria

- Distinguish earlier and later distances with exact days, hours and minutes. Use the current UTC or log-local axis without workstation timezone conversion. Retain the stable button names and describe the destination minute and distance without requiring hover.
- At a known boundary explain why a direction is unavailable. Hide obsolete distances, timestamps and endpoint claims during loading, errors and scope changes. Preserve retry behavior and late-response handling.
- Keep focus on the same control when stepping. Retain the original sample, byte marker, scroll position and mode. Avoid new requests. Keep controls readable at compact sizes without moving the pattern under the pointer between the clicks of a double-click.

## Test Cases

One-minute steps, mixed units, day boundaries, pre-epoch and epoch, long distances, each endpoint, a single active minute, other groups inside a gap, both time axes, pending and failed reads, changed pattern and repeated steps.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs081-nav-1
git diff --check
```

Run a small synthetic Windows fixture at 660 × 520 and 691 × 650. Check real scoped navigation and narrow layouts. Use fresh output directories. Require independent review and full-commit Windows, Ubuntu and frontend CI.

All 93 frontend and 13 driver tests passed. Four neighbor cases passed again under America/Los_Angeles and Asia/Shanghai. The Windows release build passed the standard 33 checks and 14 checks per window on an 810-byte fixture. Two events 2 ms apart across the epoch showed distinct minutes one minute apart. The longest step spanned 2,932,895 days, 21 hours and 56 minutes. The original pattern stayed under the pointer through both clicks and the byte-zero marker and scroll position survived repeated steps.

## Expected Files

Desktop investigation, styling, relevant frontend tests and this contract.

## Risks

Treating a distance as an event-free period, including untimed events, stale feedback, hiding text, moving focus or destabilizing the stacked layout.

## Open Questions

None.

## Review Focus

Sparse and civil time semantics, exact mixed units, keyboard access, geometry and bounded reuse of the existing neighbor result.

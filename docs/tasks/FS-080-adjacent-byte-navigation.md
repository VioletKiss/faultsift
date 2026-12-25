# FS-080: Step through adjacent evidence bytes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Check bytes next to an exact source marker without repeatedly entering long decimal file offsets.

## Context

The FS-079 value readout helps distinguish adjacent controls, multibyte sequences and malformed evidence. A character step skips individual bytes. A page-relative calculation can miss adjusted UTF-8 edges. Move by one absolute file byte using the existing FS-066 locator.

## In Scope

Previous and next byte actions for a located marker, local arrows in the focused source view, boundary handling, tests and compact Windows verification.

## Out of Scope

Searching, selecting ranges, global keys, changing page sizes, interpreting multibyte sequences, additional commands, prefetch or caching, modifying bytes or clipboard behavior.

## Dependencies

Continue FS-079. Preserve exact-byte addressing, FS-075 retry behavior, pattern and minute navigation and the FS-078 desktop check.

## Technical Constraints

Use BigInt for absolute arithmetic. Keep the confirmed location separate from the editable draft. Use the current bounded page or the existing source_at_byte command once per off-page action. No read on focus, invalid actions or in-page moves. Do not retain pages. No API or dependency changes.

## Acceptance Criteria

- Offer previous and next file byte actions only while an exact marker exists. Operate from the confirmed offset, even after draft edits. Disable directions at file boundaries. Never wrap. Retain sample, mode and scope. Reveal the target in hex with the correct value and sample membership.
- Support Left and Right in the focused marked hex reader. Respect existing text selection, key modifiers, composition, repeat and native input editing. Leave the source view focused after a successful step unless focus has moved away while waiting. Keep other navigation and marker clearing intact.
- Cross adjusted page boundaries in both directions without skipping or duplicating bytes. No stale values during loading or on error. Retry the same absolute offset after a transient error and ignore superseded results. Preserve exact offsets beyond the safe integer range and at both ends.

## Test Cases

Byte zero and last byte, one-byte input, large offsets, CRLF, sample and context, split UTF-8 and malformed bytes, edited and invalid drafts, inactive shortcuts, held keys, delayed failure and retry, selection changes and late responses.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs080-nav-1
git diff --check
```

Check a small Windows binary fixture at 660 × 520 and 691 × 650 with real key events and both controls. Compare offsets, bytes and marker positions to the fixture around adjusted boundaries, edges and invalid sequences. Require independent review and exact-commit Windows, Ubuntu and frontend CI. Use a new output directory per run.

All 91 frontend tests and 13 driver tests passed. The release executable passed the 33 standard checks and 72 checks per window on a 45,891-byte fixture. Keyboard and mouse steps crossed offsets 8207 and 8208 in both directions. Tests also covered a native input caret, selected hex text, sample boundaries, NUL, CRLF, malformed bytes and both file ends. The input check inspected the caret before clearing the browser selection.

## Expected Files

Desktop byte jump and source panel, frontend tests, styling if needed, and this task.

## Risks

Rounding an address, stepping from a draft, duplicate reads, hijacking native selection, moving focus after a late reply and failing to reset the old marker.

## Open Questions

None.

## Review Focus

Address arithmetic, exact local and off-page requests, keyboard isolation, reader visibility, stale replies and boundaries.

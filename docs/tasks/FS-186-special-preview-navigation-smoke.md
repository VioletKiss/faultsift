# FS-186: Exercise special-character jumps in the desktop navigation driver

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep FS-185 keyboard navigation to actual special bytes under repeatable desktop regression coverage.

## Context

The existing smoke checks malformed previews and direction controls. A regression could lose the new action for U+0000, reuse a direction offset, stay on Last, or unnecessarily read the same evidence again.

## In Scope

Extend the 8,315-byte fourth synthetic fixture in place. Add independent expectations for the special-character actions and their exact destinations in both fields. Observe source requests around keyboard jumps. Add portable negative tests and document the checks.

## Out of Scope

Product changes, new dependencies, real user input, re-running large files, new permissions, altering selection semantics or replacing the existing direction and encoding checks.

## Dependencies

Verified FS-185, the FS-148 direction fixture, the existing desktop driver, its isolated bridge instrumentation and ADR-0008.

## Technical Constraints

Keep the seven input paths, size limits, prior coordinates and prior checkpoints. Preserve the 8191 aligned cut. Use known fixture addresses and keyboard input. Forward real requests and restore the bridge even on assertion failure. No synthetic evidence replies or setting focus at a jump destination.

## Acceptance Criteria

- A literal code label has no special action. The repeated group offers one ready, named, correctly addressed action in each field on First and Last. Retain direction controls and invalid previews.
- From Last in the 00:17 scope return to First and locate NUL at 8174 in the logger, then U+200B at 8193 in the message. Repeat each jump locally. Check visible focus and marker, page, sample highlight, field, offset, byte value, UTF-8 readout, direction notice and minute.
- Each remote jump must use one exact First lookup. Repeats reuse the page. The portable tests reject missing, extra, stale and misdirected actions or reads.
- Retain all 166 earlier checkpoints. Reproduce the same extended results twice and demonstrate failure on FS-184 for missing actions.

## Test Cases

Both fields, both samples, literal names, damaged bytes, two direction controls in different fields, a page cut inside U+061C, repeated jumps and a 660 × 520 viewport. Check hashes and exclusive access after exit.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/preview.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/preview.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs186-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs186-nav-2
```

Run the following negative control separately and confirm the reason for failure.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs185/baseline/faultsift-desktop.exe target/fs186-before-185
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All checks in the first block passed, including 94 portable tests. Two runs against the same FS-185 Windows binary produced identical 170-check sequences. Removing the four special jumps (8174 twice, 8193 twice) reproduced all 166 prior records in order. The observed reads were Last page 0 and First lookups at 8174 and 8193.

The FS-184 negative control exited 1 after 130 matching checks. The real logger lacked the required U+0000 action. Recomputed the executable and input hashes across the four reports including the prior baseline. Only the fourth fixture changed, with its size preserved. All 56 post-exit exclusive open and lock cycles succeeded.

## Expected Files

- docs/acceptance/desktop/preview.cjs
- docs/acceptance/desktop/navigation.test.cjs
- docs/acceptance/desktop/run_navigation.cjs
- docs/acceptance/desktop/README.md
- This task spec

## Risks

Using the response as its own oracle, checking a direction button instead of a special button, overlooking a stale byte on a repeat, or hiding a real request failure behind a stub.

## Open Questions

None.

## Review Focus

Independent coordinates and complete byte evidence, request checks, isolated bridge lifetime, failure sensitivity and preserved coverage.

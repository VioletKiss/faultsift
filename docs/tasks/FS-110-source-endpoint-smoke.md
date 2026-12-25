# FS-110: Verify source endpoints in the packaged reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions in reaching exact final bytes from a split class and a text selection in the Windows navigation smoke.

## Context

FS-108 and FS-109 introduced end actions exercised by local probes. The existing tracked Spring Boot fixture already has a split cause with decoys, a selection across class boundaries, repeated text, malformed bytes and a valid U+FFFD. Reuse it to avoid an additional native session or data file.

## In Scope

Extend the packaged driver, portable assertions and usage instructions for file-backed endpoint navigation.

## Out of Scope

Product or release changes, dependencies, new fixtures, changes to the replacement simulation, heavy runs and new IPC interception.

## Dependencies

FS-102 original selection smoke, FS-107 two-file navigation, FS-108 and FS-109.

## Technical Constraints

Keep the 73 original checks and both input hashes, CLI, isolation, cleanup and failure handling. Use real key events and independent fixture coordinates. Retain compact reports with no raw source or paths.

## Acceptance Criteria

- Jump to the end of the actual first-sample cause split across pages from Last in text and from the class start in hex. Check source focus, final glyph or byte visibility and exact class, sample and page contents. Keep the minute and existing class start and adjacent-page checks.
- Assert the selected range and byte length on activation and while stepping inside. Verify both end and return actions, including a last byte within the primary annotation. Check that leaving and coming back does not restore an expired range.
- Distinguish the truncated UTF-8 sequence from a valid replacement. Check exact byte value, visible marker, keyboard focus and clearing on return to text. Continue to exercise native arrows without moving focus in the driver.
- Reject wrong offsets, lengths, hidden targets, stale ranges and missing or wrong actions in portable tests. Produce two successful runs and demonstrate detection on an earlier build.

## Test Cases

660 × 520 window, suppressed decoy cause, exact final byte in text and hex, backward range across a message and class, repeated frame, two-byte malformed sequence and three-byte valid U+FFFD. Preserve read retry, replacement and second input checks.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/selection.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/selection.cjs docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs110-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs110-nav-2
git diff --check
```

Reuse the verified FS-109 release executable. Reconcile both runs with FS-109 and check older-build failure and cleanup. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Syntax, both formatting checks, 32 portable tests and diff checks passed. Both Windows runs on FS-109 produced identical 89-check arrays. All 73 former checkpoints matched in order and content.
- The cause ended at byte 32,996 with n in text and 6e in hex. The selected text reached byte 405 inside the primary class. Two identical-looking replacements selected [195, 197) and [203, 206). Moving from 195 to 194 and back retired the selection.
- The FS-108 executable passed the initial 14 checks, then exited with code 1 when the first selection lacked its expected [306, 406) range. Both fixture hashes matched FS-109 on all three runs and all six inputs allowed exclusive reopening and locking after exit.

## Expected Files

Navigation and selection helpers, portable tests, README under docs/acceptance/desktop and this task.

## Risks

Testing the beginning of a clipped token instead of its final bytes, confusing two rendered replacements or validating a stale marker. Derive coordinates from the original fixture and check endpoint geometry independently.

## Open Questions

None.

## Review Focus

Real input, annotation identity, final byte coordinates, negative controls, old coverage and report contents.

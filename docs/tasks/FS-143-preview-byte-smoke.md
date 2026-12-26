# FS-143: Exercise invalid preview jumps in desktop acceptance

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions in the complete path from a lossy preview in a pattern row to the original invalid bytes of its first sample.

## Context

FS-140 through FS-142 rely on agreement between Rust offsets and the two React field actions. The Windows navigation check already exercises source-page diagnostics and logger edges but has no malformed representative header. A valid replacement character can look identical to a decoded error.

## In Scope

Extend the desktop navigation driver with one small Logback fixture, field checks and keyboard jumps in a compact window. Add portable negative tests and document this scenario.

## Out of Scope

Product or CI changes, modifications to existing fixtures, new dependencies, large-file runs, release tooling and benchmarks.

## Dependencies

Verified FS-142 and the existing FS-138 desktop navigation driver.

## Technical Constraints

Use the existing isolated app and native picker. Preserve both prior fixture hashes, every prior checkpoint and their order. Keep the third generated input below 128 KiB, record and check its hash after exit on success and failure, and do not alter the released picker. Check fixed expected bytes independently of the displayed previews. No mocked source replies or polling without a bound.

## Acceptance Criteria

- Check two identical-looking pattern previews with literal and malformed bytes. Verify the row warnings, both detail warnings and the two correctly named actions on the affected sample only.
- Select the later minute and the repeated pattern. From Last, activate the first-sample logger action using Enter. Follow the message action across a page boundary. Verify the exact highlighted byte and field, original hex page and selected bytes, sample and minute, visible marker and reader focus.
- Add portable failures for wrong or missing field evidence, wrong samples or pages, misplaced or hidden markers and lost focus. Run twice on FS-142 and compare against all 124 original checkpoints.
- Confirm the augmented check rejects FS-140 for the missing logger warning and FS-141 for the missing actions. Verify all fixture hashes and exclusive access to each file after exit.

## Test Cases

Multibyte prefixes and literal U+FFFD, invalid one- and two-byte sequences, CRLF, a long thread field, three records with two groups in two minutes and evidence on either side of the first 8 KiB boundary.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/preview.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/preview.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs143-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs143-nav-2
```

Run separately as negative controls and confirm failure reasons and completed prefixes.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs141/baseline/faultsift-desktop.exe target/fs143-before-140
node docs/acceptance/desktop/run_navigation.cjs target/fs142/baseline/faultsift-desktop.exe target/fs143-before-141
```

Compare with the preceding 124-check Windows report from FS-142. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All 49 portable tests and format, syntax and diff checks passed. Two Windows runs on the FS-142 executable produced identical lists of 129 checkpoints, retaining the previous 124 unchanged. The new 8,343-byte input placed the logger target at 8189 (ff) and message target at 8202 (e2). The selected minute stayed at 00:17 while the reader returned to the first sample from 00:03.

The negative controls stopped at the expected checks. FS-140 completed the original 124 and failed on the missing logger warning. FS-141 completed 126 and failed on the missing first-sample action. Both completed prefixes matched the positive run. All five reports including the original baseline matched their executable and fixture hashes. Each of the 14 generated files allowed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop acceptance runner, navigation orchestrator, preview scenario, portable navigation tests, README and this task.

## Risks

Passing on stale state, accepting a marker for another field, counting a replacement glyph as a malformed sequence or losing cleanup after failure.

## Open Questions

None.

## Review Focus

Fixture ownership, independent offsets, real input, failure sensitivity, stable reports and cleanup.

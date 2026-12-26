# FS-148: Verify preview direction control jumps in the desktop smoke

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Detect an incorrect field, byte or sample when following the first direction control from a representative preview.

## Context

The current Windows smoke verifies FS-142 invalid byte actions and direction controls in source context. Neither check would fail if a field action jumped to the page's first direction control, or if it computed a byte address from the lossy text.

## In Scope

Add a compact synthetic Logback case through the existing isolated native picker, portable positive and negative checks and a description in the desktop acceptance guide.

## Out of Scope

Product changes, release driver changes, external fixtures, new dependencies, CI changes, heavy performance runs and new response overrides.

## Dependencies

FS-143 preview smoke and the independently verified FS-147 application.

## Technical Constraints

Retain the three generated inputs and the original 129 checkpoints in order. Add at most one generated file under 128 KiB using a picker-approved name. Record its byte length and SHA-256 and verify after exit even on failure. Keep the bounded waits and existing app isolation. Use genuine keyboard input and compare exact bytes against independently known fixture positions. No IPC replacement or setting focus on the destination.

## Acceptance Criteria

- Confirm literal code labels do not acquire field actions. With a later minute selected and Last active, verify one usable, correctly named and addressed action per affected field.
- Jump to the first sample's logger past an earlier thread control, then jump to the message control spanning a nominal source boundary. Keep the selected minute and pattern, source focus, correct visible byte and field, complete page bytes, sample highlight and UTF-8 unit. Distinguish the page notice from the target.
- Keep negative checks for wrong labels and positions, stale actions, wrong sample, missing focus, exact page and marker visibility. Confirm the prior executable fails for the missing actions.
- Run twice on FS-147. Compare both reports and the retained prefix against the original FS-147 run. Check generated file hashes and exclusive file access after exit.

## Test Cases

Malformed sequences before actual controls, literal U+ text, preceding control inside the thread name, mixed two- and three-byte scalars, UTF-8 alignment across byte 8192, CRLF, two active minutes, keyboard activation and evidence on both pages.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs148-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs148-nav-2
```

Run the negative control separately and inspect its reason and completed prefix.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs147/baseline/faultsift-desktop.exe target/fs148-before-146
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All syntax, format and diff checks and 52 portable tests passed. Two runs on the FS-147 executable yielded identical lists of 133 checkpoints with all 129 earlier checks intact. The fourth input is 8,315 bytes. The first page notice referred to the thread at 25, while the logger action reached byte 8176. The message action reached byte 8191 at the start of the adjusted second page. Both jumps preserved the 00:17 selection and highlighted the corresponding field in the first sample.

The FS-146 negative control passed the first 130 checkpoints in order and exited with code 1 at the missing logger direction action. For the previous report, both positive reports and the negative report, executable and fixture hashes matched. Each of the 15 generated files allowed two exclusive open, lock and unlock cycles after exit.

## Expected Files

Desktop acceptance runner, navigation orchestration, preview helper, portable navigation tests, desktop acceptance README and this task.

## Risks

Using the application's own addresses as the oracle, accepting a preceding control or a stale selection, passing on an invisible marker, or leaving a fixture locked after an expected failure.

## Open Questions

None.

## Review Focus

Independent byte coordinates, scope, keyboard focus, full hex evidence, failure sensitivity and unchanged earlier coverage.

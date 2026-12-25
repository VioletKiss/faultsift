# FS-078: Reproduce scoped keyboard transfers in the desktop smoke check

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch regressions where moving between a minute and a pattern also activates the destination, drops the investigation or loses the selected evidence.

## Context

During FS-077 review a repeated Enter arrived at the newly focused pattern and triggered a real native click. A component keydown test cannot by itself verify WebView2 activation. Extend the existing small executable check. A separate large fixture or an untracked local script would make the regression harder to repeat.

## In Scope

Both directions with local arrows and held Enter, real focus and selection checks, portable negative cases and reproduction instructions.

## Out of Scope

Product changes, new logs, changes to release baselines, dependencies, additional browser automation packages, startup logic, CI job changes and large benchmarks.

## Dependencies

Continue verified FS-077 and preserve the FS-055 and FS-067 navigation harness.

## Technical Constraints

Reuse the existing single synthetic fixture, isolated application, native picker and loopback connection. Use real desktop input events, bounded observations and condition-based waits. Never record source text in the report or retry a failed assertion.

## Acceptance Criteria

- Exercise both links before pattern selection and after locating a byte inside an exception class. Hold Enter across the focus change, observe a real repeated keydown on the destination, release it and reject any destination click, wrong minute, changed selection or invisible focus. Verify local arrows without manually focusing the destination.
- Retain the original checks, including the full rendered page, marker position and selected bytes. Keep the original fixture and CLI. Record compact checkpoints and fail closed on missing input.
- Include portable negative tests for incorrect input or state and document Windows reproduction. Repeat two isolated runs and demonstrate a negative control using a separate local copy.

## Test Cases

Unselected row, selected row in hex, both directions, direction keys, repeat flag and target, accidental activation, wrong focus, missing key release, reset and retained byte evidence.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs078-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs078-nav-2
git diff --check
```

Use a new directory for each repeat. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

On Windows, two fresh profiles each passed all 33 checks in one launch with the same 38,516-byte fixture. The reports were identical. A negative control in an isolated driver copy stopped propagation of the first repeated Enter keydown at the target pattern, leaving the native button action intact. The event trace showed the unexpected destination click and the pattern became selected. The smoke check failed on the input sequence after two successful arrow checks, with no restart.

Initial review found that filtering untrusted events could hide a scripted click on an already selected pattern. A second negative control called the destination's click method during the repeated Enter with a byte marker active. The corrected driver rejected the extra click after 23 successful checkpoints, without restarting. All 13 portable tests passed.

## Expected Files

Navigation driver, portable tests, quick check guide and task record.

## Risks

Accepting a dropped key as success, mistaking reselected evidence for retained evidence, checking only window bounds, recording arbitrary DOM data and introducing timing dependencies.

## Open Questions

None.

## Review Focus

Independent expectations, exact event delivery, trustworthy failure signals, preserved checks and bounded reports.

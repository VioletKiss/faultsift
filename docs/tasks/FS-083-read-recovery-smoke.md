# FS-083: Reproduce held Enter during Windows read recovery

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop verification

## Goal

Protect explicit retries and minute lookup against native Enter auto-repeat in the repeatable desktop smoke check.

## Context

FS-082 fixed extra reads that can happen before a key is released. Simulated component keydowns cannot establish that WebView2 activates a replacement button or implicitly submits a form. A Windows read-only byte lock on the existing generated fixture can reproduce a real temporary read failure without modifying the fixture or injecting application behavior.

## In Scope

Extend the Windows navigation driver with a transient read error, a failed manual retry, successful recovery and a gap lookup. Add portable negative tests and document reproduction.

## Out of Scope

Product code, CI configuration, published acceptance records, new dependencies, real user logs, large-file runs, system-wide input or permission changes.

## Dependencies

Use the verified FS-082 branch. Preserve the FS-055 harness, FS-067 addresses, FS-078 event checks and FS-079 value checks.

## Technical Constraints

Keep the existing CLI, isolated process, synthetic fixture and native picker. Lock a single byte in that fresh file using read access only. Bound the helper lifetime and release the lock even on scenario failure. Observe browser input without changing application handlers. Keep reports bounded and free of original text. Never retry failed assertions.

## Acceptance Criteria

- Preserve the original 33 checkpoints. From a different page, request a locked byte. Verify an explicit retry fails and moves focus to the new retry action. Send a real repeat there and then release Enter. Detect duplicate clicks, duplicate load transitions, missing input, lost focus and stale evidence.
- After unlock use a fresh keypress without refocusing the button. Verify the full recovered page, selected bytes, exact marker, focus and visibility. Keep the chosen group and minute.
- Hold Enter on a missing minute through its result. Require one submission, one loading transition, correct suggestions and no change to the source. Verify both input sequences in portable tests including negative cases.
- Compare the fixture after the run and keep normal runner cleanup and startup retry behavior.

## Test Cases

Native success and failure paths, prevented and unprevented repeats, changed input target, missing release, scripted or duplicate click, extra load, wrong gap choices, lost focus, exact recovery, original byte identity, cleanup when an assertion fails.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs083-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs083-nav-2
git diff --check
```

Use the verified FS-082 release executable. Compare reports between fresh runs. Confirm rejection of the pre-fix FS-081 build and that a failure releases the lock. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

All 15 portable tests passed. Two fresh FS-082 runs produced identical 37-check results, including the original 33 unchanged. Each held key caused one load. The recovered byte at offset 32,941 remained marked after the gap lookup. The stock driver rejected FS-081 at the extra retry click. A separate temporary copy that went directly to the gap check after positioning the marker rejected the extra minute submission on FS-081. Both failures left the 38,516-byte fixture unchanged and available for exclusive read access.

## Expected Files

Windows navigation driver, portable assertions and tests, guide and this record.

## Risks

A false pass from a missing repeated key, a scripted click, a lock helper exiting before the check, or a retained lock after failure.

## Open Questions

None.

## Review Focus

Real native activation, bounded lock cleanup, deterministic assertions, stable fixture and preservation of earlier scenarios.

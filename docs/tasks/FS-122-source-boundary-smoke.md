# FS-122: Exercise source boundaries in Windows navigation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Make the Windows reader regression detect misleading evidence at page and sample boundaries.

## Context

The fifth page of the first Spring sample starts partway through a class name and extends past the sample into another event. A page can continue a line while the selection crosses an entirely different boundary. The existing fixture and known byte intervals let the driver verify both independently.

## In Scope

Extend the existing selection exercise and Spring evidence checks in the Windows driver. Verify selection membership and physical continuation hints against fixture bytes. Add portable assertion tests and document the checks.

## Out of Scope

Product changes, CI configuration, dependencies, extra fixtures or scans, release materials, new IPC overrides and performance claims.

## Dependencies

FS-119 desktop smoke and FS-120 and FS-121 packaged feedback.

## Technical Constraints

Keep all 102 prior checkpoints in order and both synthetic fixtures unchanged. Use the existing WebView2 selection and keyboard helpers. Do not infer expected boundaries from the UI, alter the application state to obtain the expected output, add arbitrary sleeps or include raw evidence in reports.

## Acceptance Criteria

- Verify the correct physical continuation text and accessible reader description at each Spring page check in text or hex. Include full boundaries, either edge, both edges, the adjusted UTF-8 split, the prelude and the last sample. Reject hidden, duplicated, missing or stale labels.
- On the fifth page select [37797, 37920) from the stack into the next event, including Chinese text. Use Ctrl+Enter and both endpoint actions. Verify the exact byte interval, 10 sample and 113 following bytes, current byte membership, focused marker, visible selection feedback and correct return to text. Check the expected membership of existing selections too, including retirement after leaving a range.
- Retain file, sample and class checks, real input, isolation and cleanup. Require negative tests for wrong labels or counts, accessibility mismatches, hidden or stale feedback and wrong endpoints. Show that the previous executable fails specifically on missing continuation feedback.
- Run twice against the verified FS-121 executable. Compare the reports with each other and the previous run. Confirm both fixture files in each output directory retain their original hashes and can be locked after exit.

## Test Cases

Complete short sample and context, wrapped physical lines, nonzero offsets and the shifted 界, whole-sample interior, prelude replacements, cross-event selection with a shorter UTF-16 length than the byte length, both endpoints and expired range.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/selection.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/selection.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs122-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs122-nav-2
```

Run the same driver on the retained FS-120 executable in a fresh directory as a negative control. Use independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Syntax and format checks, 39 portable tests and the diff check passed. The two FS-121 WebView2 runs produced identical reports with all 102 original checks and four additions between cause end and hex end. The mixed selection covered 123 bytes (115 UTF-16 units). The marker moved from 37797 to 37919 and back before returning to text.

FS-120 exited with code 1 after the first four checks. Its first sample page lacked the expected 末行延续到下一段. Before adding the line checks, the selection assertions alone rejected FS-119 after 19 checks for missing membership. Both negative reports matched the corresponding positive prefixes. The failure messages came from driver stderr. All eight fixture files across the FS-121 baseline, FS-120 negative and two final runs retained their original hashes and passed two exclusive lock and unlock cycles after exit.

## Expected Files

Desktop navigation and selection helpers, portable navigation tests, desktop acceptance README and this task.

## Risks

Using active byte membership for the full range, checking only the visible sample highlight, comparing character counts with bytes, relying on the application for expected values or demanding on-screen visibility of an intentionally scrolled-away toolbar.

## Open Questions

None.

## Review Focus

Independence of expected bytes and edges, sensitivity to broken feedback, compact-window visibility, ordered check preservation and release of fixture handles.

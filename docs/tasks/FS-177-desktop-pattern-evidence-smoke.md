# FS-177: Exercise pattern scope and split evidence in the desktop smoke check

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Protect the path from a filtered pattern preview to its original bytes and back to a different whole-file leader.

## Context

FS-174 through FS-176 used local desktop comparisons. Keep a small repeatable check in the existing Windows driver and portable suite. One extra Logback input can distinguish preview provenance, a CRLF split between source pages and tied whole-file maxima on different result pages.

## In Scope

Append six named checkpoints to the existing 157. Open a seventh, bounded synthetic input through the native picker after session recovery. Check minute previews, both halves of a split CRLF, global tie navigation and retaining the last sample in hex. Add portable fixture and negative assertions and update the desktop guide.

## Out of Scope

Application changes, new permissions, external inputs, simulated host responses, release scripts, new dependencies, CI changes and large scans.

## Dependencies

Verified FS-176 desktop and FS-173 acceptance sequence.

## Technical Constraints

Keep all six existing inputs byte-identical. Use the same isolated profile, keyboard controls, compact viewport and bounded hashing of generated inputs, including on failure. No raw log text or session credentials in the report. Keep the existing command and launch/teardown safeguards.

## Acceptance Criteria

- In 00:03 verify exact scoped and file counts, message previews and separate indications for a 00:17 representative and an invalid first timestamp. A matching first sample gets no notice. The minute action selects its own winner.
- Inspect raw original and highlighted sample, ranges, continuation notices and accessible descriptions for the CR at the end of the first page and the LF at the start of the next page. Include both text and hex.
- Clear the filter. Locate the first of two tied five-occurrence groups on different pages, including untimed contributions. Verify the second page's final row, focus and visibility, original sample and the last sample in hex. Repeating the action preserves the evidence and returns focus to the same row.
- The 163 checks are reproducible. FS-173 fails on missing preview provenance after 157 checks, FS-174 on the first missing split notice after 158 and FS-175 on missing global navigation after 160. Preserve matching prefixes and prove input integrity and post-exit release.

## Test Cases

Independent fixture coordinates, wrong counts, date or sample attribution, missing or hidden notices, wrong edge, changed source or highlight, wrong group, stale focus, clipped rows, lost hex evidence, earlier desktop controls and cleanup.

## Verification

```text
node --check docs/acceptance/desktop/frequency.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/frequency.cjs docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/run_navigation.cjs docs/acceptance/desktop/navigation.test.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs177-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs177-nav-2
```

Expect exit 1 for these older binaries at the stated checkpoints.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs174/baseline/faultsift-desktop.exe target/fs177-before-173
node docs/acceptance/desktop/run_navigation.cjs target/fs175/baseline/faultsift-desktop.exe target/fs177-before-174
node docs/acceptance/desktop/run_navigation.cjs target/fs176/baseline/faultsift-desktop.exe target/fs177-before-175
```

Use the verified FS-176 executable for two positive runs. Compare all original entries with its baseline, check hashes and exclusive reopen after exit. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Four syntax checks, formatting, diff validation and all 88 portable tests passed. The Windows runs used the verified FS-176 desktop (SHA-256 f59f26aa4808a31ed07adf3c37df91e1da4635ee2ec995ca77d863fca080280d). Both passed with identical 163 checks, including the exact ordered 157-check baseline. No application or dependency changes.

An initial trial distinguished a long identifier-like continuation as exception evidence. The final input uses non-identifier padding so that the first order and later orders share a group. The seventh fixture is 11,544 bytes (SHA-256 741e92e8eb27ff1685098e4647342396b1bfa9dc379eb04057acb336edd94629). It exercises order IDs 11, 22 and 71 in the previews, CR and LF at offsets 8191 and 8192 and first and last global evidence at offsets 10656 and 11480.

FS-173, FS-174 and FS-175 each exited 1 with the expected assertion after matching 157, 158 and 160 checks respectively. The failures identified absent preview provenance, a generic continuation instead of the split CR detail and the missing whole-file action. Verified executable and input digests across the baseline and five final runs. Two exclusive open and byte lock cycles per input passed after exit, 82 in total.

## Expected Files

Desktop acceptance frequency helper, navigation and run scripts, portable tests, guide and this contract.

## Risks

A stale row or a different occurrence of the same pattern could satisfy an imprecise check. Verify the actual focused selection, ordered rows, byte ranges and exact rendered sample against known input.

## Open Questions

None.

## Review Focus

Deterministic scope and evidence checks, bounded artifacts, genuine keyboard navigation, failure controls, input integrity and unchanged prior checks.

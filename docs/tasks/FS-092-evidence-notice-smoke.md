# FS-092: Exercise evidence notices in the desktop navigation check

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop verification

## Goal

Make the two independent kinds of page-local byte navigation introduced in FS-090 and FS-091 reproducible in the Windows desktop check.

## Context

The existing check exercises byte jumps but its input is valid UTF-8 without direction controls. Component tests alone cannot establish that the real parser, page metadata, WebView2 focus and rendered hex marker agree on offsets.

## In Scope

Extend the synthetic prelude, Windows navigation scenario, portable assertions and guide. Include interleaved malformed sequences and direction controls, plus a genuine U+FFFD.

## Out of Scope

Product changes, CI configuration, dependencies, published acceptance records, large logs, new permissions and real user data.

## Dependencies

Use the verified FS-091 build and the FS-083 harness.

## Technical Constraints

Keep the existing CLI, native picker, bounded fixture and isolated session. Derive expectations from explicit fixture coordinates independent of application output. Keep the sample bytes, earlier scenarios and cleanup checks. Do not log raw content in reports or retry failed assertions.

## Acceptance Criteria

- Preserve the previous 37 checkpoints and the sample-relative UTF-8 and stack boundaries.
- Exercise both kinds of previous and next actions with Enter. Check exact counts, ordinal or origin, code points, accessible names, tooltips, availability at the ends, sample membership, marker, focus and visibility.
- Cover a position within a malformed sequence, both first-location buttons, text and hex views, and clearing notices away from the affected page.
- Reject missing, stale or incorrect notices and marker information in portable tests. Reject builds missing either navigation feature.

## Test Cases

Two invalid bytes forming one truncated sequence, a literal replacement character, interleaved two- and three-byte controls, adjacent starts, differing origins after switching kinds, clean pages and negative builds.

## Verification

```text
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs092-nav-1
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs092-nav-2
git diff --check
```

Compare both fresh reports and verify rejection of the FS-089 and FS-090 builds. Require independent review and Windows, Ubuntu and frontend CI for the pushed commit.

All 18 portable tests passed. Two fresh FS-091 runs produced identical results across 50 checkpoints, including the original 37 scenarios and 13 new checks. Both older builds failed on the first context page as expected. FS-089 lacked both step groups and FS-090 lacked direction steps. All four 38,543-byte files retained their SHA-256 and could be opened for exclusive read access after each run.

## Expected Files

Desktop navigation driver, portable tests, guide and this task record.

## Risks

Confusing replacement characters with malformed input, treating a continuation as a start, or accepting the wrong marker because the same byte appears twice.

## Open Questions

None.

## Review Focus

Independent fixture oracle, actual keyboard activation, page-local state, unchanged earlier coverage and clean failure paths.

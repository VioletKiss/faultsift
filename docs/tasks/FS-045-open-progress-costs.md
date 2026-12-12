# FS-045: Separate scan reporting and desktop progress sampling costs

- Status: Implemented (measurement tooling)
- Owner: Codex
- Roadmap stage: M6 follow-up after v0.1.0
- Related ADRs: 0003, 0007, 0008

## Goal

Provide a reproducible way to separate scan reporting and desktop sampling costs on the larger-than-RAM fixture while keeping the 200 ms production interval.

## Context

[FS-043](../acceptance/v0.1.0/open-performance.md) measured a combined change across two revisions. A no-op observer would still include the extra scanner boundary bookkeeping. Compare the old scan path, the current scan path without polling and the unmodified desktop on the same release baseline.

## In Scope

Build isolated Windows comparison executables, automate the existing paired driver, validate evidence before archiving and replay the comparison. Include the cost of IPC and rendering together in the UI comparison.

## Out of Scope

The owner deferred long log runs during execution to prioritize development. Completing and publishing the six-run experiment is deferred. No production changes, new dependencies, altered cancellation, performance gates, release changes or assigning causality to individual instructions.

## Dependencies

FS-041, FS-042 and FS-043. Use the released v0.1.0 source, the preceding FS-041 scan implementation and the closed 36 GiB repeating-fault fixture.

## Technical Constraints

Build in a fresh ignored directory with frozen dependencies. A and B suppress only the initial sampling timer. A also uses the four pre-progress scan implementations and their original timeline entry point. C uses the released source. Keep the picker, cancellation, profile and read policy identical. Hash the fixture by streaming before timing. Use fresh processes and profiles, sequential trials and no concurrent builds. Never archive user logs, executables or WebView profiles.

## Acceptance Criteria

- Build and identify three executables. Require ABC then CBA on the same machine with less than 36 GiB RAM. Require all six opens against the oracle and six active cancellations with old-session rereads before producing a comparison.
- Compute individual wall time, sampled host CPU and coverage, memory, cancellation and both signed contrasts per order. Keep retries and sampling gaps visible. Distinguish scan reporting (B minus A) from UI sampling (C minus B).
- Exercise replay in CI using test-only inputs derived from the prior archive. Reject incomplete runs, swapped builds, wrong input, inconsistent order or environment, invalid evidence and inconsistent timing or memory data.
- Document the partial live verification and order limitations. No cost conclusion from partial observations, production cadence change or new absolute performance gate.

## Test Cases

Real 64-bit offsets and multiline samples, uneven trial lengths, reversed order, retries, invalid hashes, changed oracle results and inconsistent samples.

## Verification

From the repository root. The build is Windows-only. The [measurement procedure](../benchmarks/progress/README.md) is separate from quick CI replay.

```text
python -B docs/benchmarks/progress/build.py
python -B docs/benchmarks/progress/run.py --help
python -B docs/benchmarks/progress/report.py --help
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
git diff --check
```

Require independent review and Windows, Ubuntu and frontend CI for the pushed commit.

## Expected Files

This contract, benchmark code and procedure in docs/benchmarks/progress, a replay test in docs/acceptance/v0.1.0, and a roadmap link.

## Risks

Build layout, filesystem caching and scheduling can mask small effects. Only host CPU is sampled. Two reversed sequences are diagnostic and cannot establish a regression threshold.

## Open Questions

None.

## Review Focus

Isolation of the variants, reproducible artifact identity, order and oracle checks, bounded evidence and conclusions supported by both sequences.

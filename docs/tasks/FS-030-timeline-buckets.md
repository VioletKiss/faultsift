# FS-030: WARN, ERROR and pattern time buckets

- Status: Completed on feature branch
- Owner: Codex
- Related ADRs: ADR-0003 through ADR-0007
- Roadmap stage: M5

## Goal

Build a bounded, exact timeline over a single local snapshot and return windowed counts linked to the corresponding M4 pattern evidence.

## Context

The M5 roadmap calls for WARN, ERROR and pattern activity. [ADR-0007](../adr/0007-snapshot-timeline-buckets.md) records time axes, overlapping series and publication semantics.

## In Scope

Core build API, bucket totals, sparse per-group occurrences, UTC and local civil axes, separate missing/invalid time accounting and borrowed time-window queries.

## Out of Scope

Desktop UI, IPC, multi-file timelines, anomaly scoring, inferred timestamps, persistence and live updates.

## Dependencies

FS-010–012 provide validated time, severity and logical events. FS-020–022 provide exact group identity and samples. Reuse File Access generation and validation and the bounded Line Access cursor.

## Technical Constraints

One parser traversal. Carry group indices from exact aggregation. Bound active buckets and occupied group/bucket pairs independently. No per-event rows. Use safe Rust and checked counts. Publish only a fully validated result.

## Acceptance Criteria

- WARN and ERROR count reliable levels regardless of pattern eligibility. Pattern occurrences reconcile with FS-022 including untimed events.
- Bucket edges, offsets, pre-epoch and unordered input are deterministic across scanner chunk sizes. Local time keeps its own axis.
- Missing and invalid timestamps preserve independent counts without entering a timed bucket.
- Window queries return sorted, borrowed sparse rows and link groups to samples in the same result.
- At either limit, an existing key can update and an unaffordable new key fails with source coordinates. A failed build exposes no partial result.

## Test Cases

Mixed severity and multi-line exceptions, repeated groups across nonadjacent buckets, missing logger, fallback, invalid calendar or level, local midnight, fractional boundaries, equivalent offsets, pre-epoch time, empty input, large gaps, high repetition and cardinality, limits, overflow, cancellation and final snapshot mutation.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo test -p faultsift-core --test timeline
git diff --check
```

Independent review and exact-commit Windows/Ubuntu CI.

## Completion evidence

Implementation commit `d1c02acd3362d3da3798b17afb99daefbd5e8301` on `feature/fs-030-timeline-buckets` passed the verification commands above. The seven public-entry integration tests include 1,200 occurrences across 120 populated buckets, time windows spanning Gregorian years 0000 through 9999, and mutation during the final callback. Independent review returned PASS and checked ten builds across five bucket widths against a separate calendar calculation.

Windows Rust, Ubuntu Rust and frontend quality all succeeded for the implementation SHA. [GitHub Actions run](https://github.com/VioletKiss/faultsift/actions/runs/48920908721).

## Expected Files

Core timeline, patterns scan integration, parser timestamp arithmetic, focused tests, ADR, architecture and roadmap.

## Risks and Review Focus

Audit mixed series, exact groups under digest collisions, time-axis labels, overlap at window boundaries, sparse memory limits, and the last externally observable callback before publication.

## Open Questions

None.

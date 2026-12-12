# FS-022: bounded pattern aggregation

- Status: Proposed
- Owner: Codex
- Roadmap stage: M4

## Goal

Publish exact, budget-limited pattern summaries for a completely scanned snapshot.

## Context

[ADR-0006](../adr/0006-pattern-identity-and-bounded-aggregation.md) defines the v1 contract.

## Dependencies

FS-021 and FS-011.

## In Scope

Core parser orchestration, exclusion reasons, exact hit verification, bounded table and sample range queries.

## Out of Scope

Persistence, approximate counts, ranking, timeline and UI.

## Technical Constraints

Safe synchronous Rust in core with explicit resource bounds and snapshot coordinates.

## Acceptance Criteria

Count conservation; update existing groups at capacity; typed errors on first unaffordable new group; publish only after EOF.

## Test Cases

Repeated and unique patterns, forced collisions, bad logger, malformed time, isolated evidence, reverse time, stale/cancel and both budget limits.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
git diff --check
```

Independent review and Windows/Ubuntu CI for the pushed SHA.

## Expected Files

crates/faultsift-core/src/patterns and focused tests.

## Risks and Review Focus

Allocation growth and early publication can break bounds or expose partial counts.

## Open Questions

None.

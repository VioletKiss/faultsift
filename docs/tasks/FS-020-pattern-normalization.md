# FS-020: pattern normalization

- Status: Implemented
- Owner: Codex
- Roadmap stage: M4

## Goal

Stream one message field into literal ranges and typed placeholder ranges.

## Context

[ADR-0006](../adr/0006-pattern-identity-and-bounded-aggregation.md) defines the v1 contract.

## Dependencies

ADR-0006 and File Access.

## In Scope

Byte grammar, deterministic priority, source binding, incremental bounded scanning and delayed commit.

## Out of Scope

Fingerprinting and aggregation.

## Technical Constraints

Safe synchronous Rust in core with explicit resource bounds and snapshot coordinates.

## Acceptance Criteria

Exact ordered coverage including arbitrary bytes; equivalence for all chunk splits; no whole-field or candidate-sized storage.

## Test Cases

Assignment conflicts, protected fields, three paths, UUID/IP/time/hex context, malformed prefixes, long decimal with invalid tail, EOF/stale/cancel.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
git diff --check
```

Independent review and Windows/Ubuntu CI for the pushed SHA.

## Expected Files

crates/faultsift-core/src/patterns and focused integration tests.

## Risks and Review Focus

Late invalidation must never replace a valid prefix.

## Open Questions

None.

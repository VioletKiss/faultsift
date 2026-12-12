# FS-020: pattern normalization

- Status: Completed on feature branch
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

## Completion evidence

Implementation commit `f18be44a21c89f9aac1497ba76374cd64065140b` passed the local checks above and independent review (PASS). Windows Rust, Ubuntu Rust and frontend quality succeeded for that commit. [GitHub Actions run](https://github.com/VioletKiss/faultsift/actions/runs/48916164184)

Golden cases cover every small window size, opaque quotes and URL queries, retained port spelling, one-MiB candidate tails and a snapshot that becomes stale with a pending match.

## Expected Files

crates/faultsift-core/src/patterns and focused integration tests.

## Risks and Review Focus

Late invalidation must never replace a valid prefix.

## Open Questions

None.

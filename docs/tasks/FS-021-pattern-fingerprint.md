# FS-021: pattern fingerprint

- Status: Completed on feature branch
- Owner: Codex
- Roadmap stage: M4

## Goal

Produce versioned canonical keys and SHA-256 fingerprints with exact streamed equality.

## Context

[ADR-0006](../adr/0006-pattern-identity-and-bounded-aggregation.md) defines the v1 contract.

## Dependencies

FS-020 and FS-012.

## In Scope

Five-field encoding, presence and types, coordinate replay, fixed-size event references and failure atomicity.

## Out of Scope

Group storage, sampling and timeline.

## Technical Constraints

Safe synchronous Rust in core with explicit resource bounds and snapshot coordinates.

## Acceptance Criteria

Golden FSPT v1 digest and chunk equivalence; distinguish missing/empty, NUL and literal placeholder spellings; no digest after failure.

## Test Cases

Logger, deepest cause, Partial and Recognized pairs; same digest bucket with unequal canonical bytes; stale and cancelled reads.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
git diff --check
```

Independent review and Windows/Ubuntu CI for the pushed SHA.

## Completion evidence

Implementation commit `8706fe0e36ff2ee4bc651b4eb08c453ce63e617c` passed the local checks above and independent review (PASS). Windows Rust, Ubuntu Rust and frontend quality succeeded for that commit. [GitHub Actions run](https://github.com/VioletKiss/faultsift/actions/runs/48916923733)

The independent v1 SHA-256 golden matches across parser and source splits. Separate replay windows each read exactly 128 KiB for two distant 128 KiB literal fields.

## Expected Files

crates/faultsift-core/src/patterns, manifest and tests.

## Risks and Review Focus

Digest equality alone cannot establish pattern identity.

## Open Questions

None.

# FS-022: bounded pattern aggregation

- Status: Completed on feature branch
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

The caller supplies a pattern limit, a table-byte limit, a scanner chunk and a pattern read-window size. Each group costs one fixed entry and one bucket head. The first insertion reserves both arrays once, up to the smaller capacity allowed by the two limits. The scanner and the two independent replay windows are separate, explicit scratch allocations. Canonical comparison uses two additional fixed 4 KiB blocks. No event text is retained in the table.

Search the digest bucket and compare against each matching representative before checking capacity. A hit increments the count and replaces the last sample. An unaffordable miss returns `BudgetExceeded` with the limiting resource, used, limit, required, snapshot generation and half-open event byte and line ranges. If both limits bind, report the pattern limit. Exclusions require no entry, including when both limits are zero.

All state belongs to one build. After the parser reaches EOF, check cancellation and explicitly validate the snapshot after the final caller callback, immediately before returning the ready set. Any failure drops the build. A retry starts a new scan.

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

## Completion evidence

Implementation commit `59388d88078ae00bd17d4e176589ac737f9196b6` passed the local checks above and independent review (PASS). Windows Rust, Ubuntu Rust and frontend quality succeeded for that commit. [GitHub Actions run](https://github.com/VioletKiss/faultsift/actions/runs/48917699409)

Acceptance tests exercise forced digest collisions, repeated hits in a full table, both budget errors, count conservation, physical sample order, 1,500 distinct groups and a file changed during the final caller callback.

## Expected Files

crates/faultsift-core/src/patterns and focused tests.

## Risks and Review Focus

Allocation growth and early publication can break bounds or expose partial counts.

## Open Questions

None.

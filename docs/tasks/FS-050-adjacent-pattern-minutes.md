# FS-050: Step through adjacent active minutes for one pattern

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Follow one pattern through its active minutes in chronological order, including minutes between the first, peak and last anchors. Return to that pattern's global page without losing the sample being read.

## Context

FS-049 can locate three anchors. Between them, ordinary timeline paging clears selection and can include many unrelated events. A dense minute series or another per-pattern index would increase storage. Instead, locate the exact current pair by binary search, then search outwards for the nearest earlier and later occurrence within the ready sorted pairs. The existing limits bound this work and traversing consecutive minutes only revisits the intervening gaps.

## In Scope

A core lookup, a scoped desktop read, and controls at the timeline for a selected group in one minute. Show the current minute count. Provide a separate action to locate that same row among all patterns.

## Out of Scope

Arbitrary time ranges, new analysis or file passes, full activity transfers, anomaly scoring, per-minute samples, changing existing reset actions, progress or resource budgets.

## Dependencies

Use the verified FS-049 branch for anchor destinations, coordinated pagers, global source state and scroll behavior.

## Technical Constraints

Use the sorted occupied pairs and constant additional space. No new indices or log content reads for the lookup. Reuse existing minute target calculation, session validation and blocking read path. Return at most two destinations, the global pattern page and the current count as a decimal string. Request only for a scoped selection or an explicit retry.

## Acceptance Criteria

- Identify the exact adjacent active minutes of this group, skipping other groups, empty gaps and untimed events. Reject a missing group-minute pair and never wrap at an endpoint.
- Enable each direction only when available. Preserve keyboard focus for repeated steps. A pending lookup must not expose obsolete actions or counts. Show scope and a precise current count, including at epoch zero.
- Reuse both pagers, including scoped pattern pages beyond page one. Preserve sample, original source page and hex view with no extra source or global activity request.
- Returning to the global row clears the minute filter, retains the time page and selected evidence, and reveals the selected global pattern. Ordinary reset behavior remains available.
- Support independent retry, discard late results, and retire a stale session as in existing reads.

## Test Cases

Sparse out-of-order minutes with interleaved groups, exact endpoints, pre-epoch and epoch buckets, invalid input, a single active minute, pattern and timeline page boundaries, repeated keyboard activation, delayed failures, transient read errors and large counts.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Use a small Windows desktop fixture at 660 × 520. Step in both directions over unrelated activity, across page boundaries, then return to the original global pattern and compare evidence. Require independent review and Windows, Ubuntu and frontend CI for the pushed commit.

Reuse the [FS-049 fixture](FS-049-pattern-minute-navigation.md#verification). Select the last sample in hex and jump to the earliest minute. Activate the next-minute control twice with Enter, then go back one step. Expect counts 1, 5, 2 and 5. The forward control retains focus even at the last minute. Return to the global row on pattern page 3, retaining timeline page 2 and the same sample.

## Expected Files

Core timeline and tests, desktop adapter and tests, typed API, investigation controls and styles, frontend tests and this contract.

## Risks

Time order differs from source order. Sorting by global group index alone would be incorrect. A late reply can misdirect navigation if it outlives its exact selection.

## Open Questions

None.

## Review Focus

Exact pair lookup, bounded work, no stale navigation actions, evidence and keyboard continuity, and reset behavior.

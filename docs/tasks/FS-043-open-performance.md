# FS-043: Paired desktop open performance comparison

- Status: Implemented
- Owner: Codex
- Roadmap stage: M6 follow-up
- Related ADRs: 0003, 0007, 0008

## Goal

Check for repeatable changes in desktop open time, memory and cancellation after [FS-042](FS-042-open-progress.md).

## Context

The single FS-042 observations exceeded the [FS-041](FS-041-windows-desktop-reads.md) historical open times. Cache and run order varied. Compare both builds again in the same environment.

## In Scope

One common Windows acceptance mode, paired measurements, reproducible summaries and reviewable evidence.

## Out of Scope

Changes to production code, progress cadence, resource limits, dependencies or release policy. No product performance threshold.

## Dependencies

Use unmodified release builds from A (00e0532) and B (a45f5db), the RC fixtures, native picker, WebView2 verifier and Windows sampler.

## Technical Constraints

Use the same locked toolchain and test driver, closed fixtures, a new process and WebView profile per execution, no probes and no concurrent builds. Stream fixture hashes outside timed runs. Keep input logs, executables and profiles out of Git.

## Acceptance Criteria

- For each of 4 and 36 GiB run AB, BA, BA, AB, in that order. Record 16 planned opens and 16 valid cancellations.
- Both builds time confirmation to populated panels. Check the oracle including exact first/last evidence after every complete open.
- Target cancellation at 50% of that process's planned open duration. Verify an active replacement, time click to recovery and reread the old sentinel. Verify and report any early finishes separately, with a bounded retry at a shorter delay.
- Report individual and paired results, throughput, observed host CPU, sampled working sets and private memory for host and tree, baseline changes, available physical memory and sampling gaps. Distinguish first attempts from retries. Assess run order and repeatability.

## Test Cases

Closed logs, repeated patterns, offsets above 4 GiB, larger-than-RAM input, cancellation, stale UI evidence, missed attempts, incomplete samples and invalid comparisons.

## Verification

Build both revisions with `pnpm build` and `cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol`. Run the Windows matrix and summary as documented in [the report](../acceptance/v0.1.0/open-performance.md).

```text
node --check docs/acceptance/v0.1.0/run_desktop.cjs
python -B -m unittest discover -s docs/acceptance/v0.1.0 -p test_open_performance.py
git diff --check
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Expected Files

This contract and acceptance tools, report and evidence under `docs/acceptance/v0.1.0`.

## Risks

OS caching, I/O contention and scheduling can dominate the elapsed time. Keep all paired observations and examine both orders. The comparison measures the combined desktop change. It cannot isolate individual callbacks or IPC costs.

## Open Questions

None.

## Review Focus

Version identity, equivalent instrumentation, order effects, cancellation criteria, evidence integrity and limited claims.

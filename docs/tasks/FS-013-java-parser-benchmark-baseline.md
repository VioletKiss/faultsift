# FS-013: Java Parser Benchmark Baseline

- Status: Completed (2026-12-12)
- Owner: Codex
- Related ADRs: ADR-0003, ADR-0004, ADR-0005
- Roadmap stage: M3 — Java Parsing

## Goal

Establish a reproducible throughput and bounded-memory baseline for the completed Java parser across all four frozen profiles and representative, multiline, malformed, arbitrary-byte, and pathological event distributions.

## Context

FS-010 through FS-012 complete the M3 parser semantics. [ADR-0005](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md) requires evidence that header classification, logical-event aggregation, and exception summarization retain bounded memory above the completed Line Access cursor. The existing [Line Access benchmark](../benchmarks/line-access.md) provides the lower-layer comparison point but does not measure Java grammar or logical events.

## In Scope

- add a stable-compatible benchmark harness for `faultsift-java-parser` with deterministic streamed fixture generation and hard-bounded workload overrides;
- benchmark all four approved profiles independently with workload names that encode profile and relevant configuration;
- measure representative header-dense event throughput and processed physical lines, bytes, and finalized events;
- measure continuation-heavy and stacktrace-heavy events, including primary causes, suppressed sections, and omission markers;
- measure a huge logical event, a physical line much larger than the scan chunk, and a whole-file fallback separately from representative results;
- measure topology-preserving malformed-header-heavy input separately from framing-damaged continuation input;
- include deterministic invalid UTF-8, NUL, and arbitrary-byte evidence;
- compare approved explicit Line Access scan-chunk candidates without selecting a new named default;
- compare parser throughput and processed-byte work with a `PhysicalLineCursor` baseline over equivalent fixture bytes;
- record fixed parser metadata/state sizes where meaningful and process RSS or allocator high-water observations when available, clearly separating logical bounds from platform observations;
- add bounded benchmark smoke/determinism tests and compile the harness in required Windows and Ubuntu CI paths without running noisy timing measurements;
- document environment, toolchain, fixture construction, seeds, commands, workload identities, cache limits, results, memory methodology, and interpretation limits in `docs/benchmarks/java-parser.md`.

## Out of Scope

- changing profile grammar, event boundaries, malformed-header policy, timestamp semantics, exception recognition, cancellation, or parser lifecycle to improve benchmark numbers;
- approving a hard performance threshold, CI timing gate, product SLA, regression percentage, scan-chunk default, or parser configuration default;
- tuning or adding caches, parallel parsing, async I/O, prefetching, event indexes, persistence, compression, or unsafe acceleration;
- rerunning or replacing the FS-009 Line Access baseline except for an explicitly labelled same-harness comparison needed to quantify parser overhead;
- claiming controlled cold-cache behavior without external platform-specific preparation;
- committing generated GB-scale fixtures or benchmark output binaries;
- adding profiles, auto-detection, dynamic grammar, mixed-profile parsing, Pattern, Timeline, Search, Tauri IPC, React UI, CLI commands, or AI benchmarks.

## Dependencies

- FS-012 — Bounded Exception Summary
- FS-009 — Line Access Benchmark Baseline, completed
- [ADR-0005: Java Log Parser Boundary and Streaming Event Model](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md), accepted

## Technical Constraints

- Fixture generation must stream or use proven sparse techniques and must not construct a complete huge line, event, stack trace, or file in memory.
- Fixtures, header locations, expected event counts, exception summaries, and arbitrary-byte payloads use fixed seeds or deterministic formulas and are verified before timing is interpreted.
- Each workload identity includes profile, fixture size/distribution, scan chunk, cache label, parser-harness version, and other settings needed to prevent unlike results from being compared as identical.
- Benchmark work must consume deterministic parser results and coordinate checksums so parsing cannot be optimized away.
- Parser processed bytes must be distinguished from event evidence span length when ranges overlap conceptually or include terminators.
- `PhysicalLineCursor` comparison must consume equivalent content bytes and use the same snapshot, fixture, backend, and scan chunk where practical.
- Representative, malformed-heavy, continuation-heavy, stacktrace-heavy, huge-line, huge-event, and fallback-only cases are reported separately.
- Fixed metadata and configured scan buffers are the primary logical memory evidence. RSS, VAS, allocator, and OS page-cache observations are supplementary and cannot be presented as exact parser-owned allocation.
- Full timing runs are manual/local. CI compiles the benchmark target and runs bounded correctness/determinism smoke tests only.
- No result may silently become a default or semantic optimization. Any later tuning or threshold requires separate evidence and approval.
- Benchmark and fixture code remains safe Rust. A focused benchmark-only dependency must not enter the crate's normal runtime dependency path.

## Acceptance Criteria

- [x] One documented stable-compatible command runs deterministic Java parser benchmarks without checked-in large fixtures or unbounded fixture construction.
- [x] Every frozen profile has an independently named representative workload with verified exact event classifications and coordinate checksums.
- [x] Results report processed bytes, physical lines, finalized events, elapsed throughput, selected scan chunk, actual File Access backend diagnostics where available, and cache-condition limitations.
- [x] Header-dense, continuation-heavy, stacktrace-heavy, malformed-heavy, framing-damaged, huge-line, huge-event, whole-file fallback, and arbitrary-byte workloads are measured and reported separately.
- [x] Equivalent cursor-only comparisons consume real bytes and provide a labelled parser-overhead baseline without replacing FS-009 results.
- [x] One or more input-size scaling series demonstrate parser-owned logical state remains fixed as file, event, line, and frame counts increase; supplementary process-memory observations are clearly qualified.
- [x] Different explicit scan-chunk candidates are compared without introducing a named default or claiming an absolute optimum.
- [x] Bounded smoke tests verify deterministic fixtures, expected classifications, coordinates, exception summaries, checksums, and hard workload limits before CI compiles the harness.
- [x] Windows and Ubuntu CI compile the benchmark harness without executing noisy full measurements or enforcing timing thresholds.
- [x] Benchmark-only dependencies remain outside normal runtime dependencies, and no parser semantics, optimization, persistence, later analysis, UI, or AI capability changes.

## Test Cases

- Generate each representative profile fixture twice and require identical bytes, physical-line count, event count, classifications, and coordinate checksum.
- Generate the same workload with a different seed where applicable and verify identity and content change predictably.
- Run bounded smoke parsing for every workload family and compare exact expected event and exception metadata before measuring timing.
- Benchmark Spring Boot Modern and Classic logger-column handling, plus Logback/Log4j delimiter handling, without combining profiles into one result.
- Benchmark repeated short header events separately from long multiline messages and stack traces.
- Force topology-preserving semantic errors and separately force missing framing so malformed events and continuation behavior are not conflated.
- Stream a physical line across many chunks, a logical event across many lines, and a fallback-only input to prove fixture and benchmark code retain no whole input structure.
- Include invalid UTF-8 and NUL in opaque fields and evidence while validating deterministic coordinates/checksums.
- Compare at least the scan-chunk candidates already documented by the Line Access baseline where practical, keeping every value explicit.
- Run equivalent cursor-only byte consumption and parser consumption against the same fixture and report the comparison limits.
- Apply hard limits to environment or command-line workload overrides and verify oversized or invalid values are rejected before allocation.
- Compile benchmark and smoke targets on Windows and Ubuntu without executing full performance runs in CI.

## Verification

Run from the repository root:

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test -p faultsift-java-parser
cargo test --workspace
cargo check -p faultsift-java-parser --benches
cargo bench -p faultsift-java-parser --bench java_parser --no-run
cargo bench -p faultsift-java-parser --bench java_parser
cargo tree -p faultsift-java-parser --edges normal
rg -n '\bunsafe\s+(fn|trait|impl|extern)|\bunsafe\s*\{' crates/faultsift-java-parser --glob '*.rs'
git diff --check
```

Review `docs/benchmarks/java-parser.md` and harness output for deterministic workload identity, truthful byte/result consumption, actual backend labels, logical versus process-memory distinctions, and explicit absence of defaults and thresholds. Required Windows and Ubuntu CI compilation must be reported separately from local timing results and must pass for the exact pushed commit.

## Completion evidence

- Implementation commit `ae54235d420491fa9506cdcedcaa13cbbaf154d9` on `feature/fs-013-java-parser-benchmark-baseline`. [Benchmark report and reproduction instructions](../benchmarks/java-parser.md).
- Verified locally with all commands above, including a full optimized Windows run across 30 configurations and the normal dependency tree. The unsafe search returned no matches. No dependency changes.
- The reviewer independently repeated the full benchmark and all task verification. The pre-push verdict was `PASS_WITH_WARNINGS` pending exact-commit CI. After verifying the three successful jobs and the completion records, final independent verdict: `PASS`.
- [GitHub Actions run](https://github.com/VioletKiss/faultsift/actions/runs/48912195091) for this implementation commit succeeded. [Rust (ubuntu-22.04)](https://github.com/VioletKiss/faultsift/actions/runs/48912195091/job/150430133206), [Frontend quality](https://github.com/VioletKiss/faultsift/actions/runs/48912195091/job/150430133414), [Rust (windows-2022)](https://github.com/VioletKiss/faultsift/actions/runs/48912195091/job/150430133662). Both Rust jobs compiled the benchmark target and ran the bounded smoke tests. Timing results were collected locally.

## Expected Files

- `crates/faultsift-java-parser/benches/java_parser.rs` and focused bounded support modules;
- focused benchmark smoke/determinism tests under `crates/faultsift-java-parser/tests/` or bench support;
- `crates/faultsift-java-parser/Cargo.toml` and `Cargo.lock` only for a justified benchmark-only dependency;
- `docs/benchmarks/java-parser.md`;
- a minimal `.github/workflows/ci.yml` adjustment only if required to compile the new benchmark target on Windows and Ubuntu.

No profile, parser semantic, core orchestration, persistence, desktop, UI, generated fixture, or AI output file is expected.

## Risks

- Fixture generation or expected-result calculation can dominate measured work or accidentally retain the complete workload.
- Descriptor-only cursor consumption can make the lower-layer comparison misleading unless equivalent bytes are consumed.
- Mixing profiles or workload families can hide expensive malformed, exception, or fallback paths.
- RSS/VAS and OS page cache can be misreported as parser-owned memory.
- Benchmark observations can be silently promoted to defaults or thresholds without a separate decision.
- Adding optimization work inside the baseline task can change semantics and make the original implementation impossible to measure honestly.

## Open Questions

None. Exact benchmark sample counts and bounded local fixture sizes may adapt to the recorded environment, but every deviation must be documented and cannot become a product default or threshold.

## Review Focus

- deterministic streamed fixture generation and hard resource limits;
- independent coverage of all profiles and representative/pathological workload families;
- verified semantic results and real byte consumption before timing;
- fair cursor-only comparison and truthful actual backend/cache labels;
- logical bounded-memory evidence versus qualified process observations;
- benchmark-only dependency isolation and CI compile-only behavior;
- absence of parser semantic changes, defaults, thresholds, persistence, optimization, later product scope, UI, and AI.

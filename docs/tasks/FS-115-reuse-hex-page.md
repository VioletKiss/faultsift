# FS-115: Reuse the formatted hex page while moving a byte marker

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Avoid reformatting the entire displayed page on each local byte step or unrelated reader render.

## Context

The current renderer slices the raw page for every annotated and unannotated portion, maps each byte to a pair of hex digits and joins the pairs again whenever the marker moves. FS-080 avoids IPC for a local step. Formatting all bytes still repeats even when only the marker and readouts have changed. A lookup table alone would still walk and join every byte on each step.

## In Scope

Reuse a single formatted string for the current immutable evidence byte array in hex mode. Keep marker and annotation composition local to the existing render. Include reproducible regression tests for work on marker movement and identity changes.

## Out of Scope

Additional pages, a document or session cache, changes to the on-disk read path, IPC, text decoding, invalid-sequence detection, navigation, new dependencies or changes to the progress interval.

## Dependencies

FS-066 exact offsets, FS-080 byte navigation, FS-099 return to text, FS-109 ranges, FS-112 unit feedback, FS-113 navigation smoke and FS-114 reader controls.

## Technical Constraints

Limit the formatted payload to the current adjusted page of at most 8,195 bytes (24,584 hex characters with spaces). Use the actual bytes identity. No address-only reuse, per-byte DOM, retained offset tables, global cache, timer or assumption that memoization is needed for correctness. Preserve the existing text slices on annotation boundaries.

## Acceptance Criteria

- Repeated local steps and jumps must not walk or convert the entire raw byte array again. Keep the exact target feedback and first-invalid indicator even when they share a position. No new reads or commands and no hex formatting in text mode.
- Keep the exact lowercase byte pairs, one space between pairs, no edge spaces, and correct sample, logger, message and class spans. Empty and full selected intervals, context-only pages on both sides, endpoints and mixed invalid bytes remain exact.
- Returning to text restores the original decoding. A new page or sample with different bytes must display its own content even at the same offset. Loading, errors, retries and stale results must not expose retired hex. Retain range, scrolling, focus, keyboard return and existing reader interactions.
- Compare conversion work on the same small Windows fixture in the prior and updated builds. Keep timings separate from any instrumentation overhead. No unapproved timing or memory thresholds.

## Test Cases

Maximal adjusted page, start and end bytes, annotations with repeated content, exact space separators, co-located invalid and target markers, high bytes, text/hex switches, multiple same-offset responses, delayed reads, a failed read and navigation away and back.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs115-nav-1
git diff --check
```

Use a focused frontend test counting indexed reads on a large bounded page. Compare the real packaged reader before and after with repeated local moves, exact independent byte checks, calls and observed formatting work. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- The maximal-page test on FS-114 observed 8,191 unrelated byte indices across four moves. The updated test observed zero. Formatting, lint, type checks, 168 frontend tests, 34 driver tests, both builds and the diff check passed. All 95 packaged navigation checks matched the previous report.
- A separate local differential probe compared the old and new reader components on 10,228 inputs across 260 page lengths. All 20,456 pairs of static text and hex renderings matched, including 1,529 empty selections, 1,198 coincident markers and 72 maximum-size pages. Independent checks also compared the rendered hex and positions to fixture bytes.
- Windows WebView2 at 1280×768 displayed an 8,192-byte page from the same 8,973-byte synthetic log. Alternate FS-114 and FS-115 for three pairs, then reverse order for three pairs. Each run used 24 warm-up arrow keys, 120 timed steps and a separate 120 steps counting base-16 Number conversions. The path crossed the first invalid byte. All 3,168 moves kept exact bytes, annotations, focus and marker visibility with zero additional IPC.
- Each of 720 counted steps per build went from 8,194 conversions to two. Across the separate 720 timed steps per build, median time from keydown capture to the source DOM mutation callback went from 2.9 to 2.6 ms and p95 from 5.1 to 4.6 ms. The first three pairs had identical pooled p95 (4.8 ms). These local observations exclude paint and file opening and do not establish latency targets.

## Expected Files

Desktop investigation view, focused frontend tests and this task.

## Risks

Retaining an obsolete string, a negative end index for an empty prefix, trailing separators, shifted annotations, splitting malformed sequences in text mode or assuming an improvement in end-to-end latency from conversion counts alone.

## Open Questions

None.

## Review Focus

Bounded memory, measured work, exact byte-to-character slicing, evidence identity, stale data and existing annotations.

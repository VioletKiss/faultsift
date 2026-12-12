# ADR-0005: Java Log Parser Boundary and Streaming Event Model

- Status: Accepted
- Date: 2026-09-03
- Deciders: FaultSift product owner
- Related tasks: FS-010, FS-011, FS-012, FS-013
- Supersedes: None
- Superseded by: None

## Context

FaultSift must turn physical lines from multi-GB Java logs into logical events without loading a complete file, event, line, message, or stack trace into memory. The parser must preserve exact source evidence from one `FileSnapshot` generation, treat a Java stack trace as part of its containing event, and remain deterministic when input is malformed or contains arbitrary bytes.

[ADR-0003](0003-large-file-byte-access-strategy.md) establishes snapshot-bound byte coordinates and [ADR-0004](0004-physical-line-access-and-adaptive-sparse-index.md) establishes the single source of physical LF/CRLF semantics and the bounded `PhysicalLineCursor`. M3 now requires a durable boundary above Line Access for Java-specific header recognition, event assembly, timestamp meaning, exception summaries, cancellation, and failure behavior.

Spring Boot, Logback, and Log4j2 permit configurable output patterns. Treating those configuration languages or current framework defaults as the parser contract would introduce format inference, ambiguous boundaries, and unbounded extension scope before FaultSift has evidence for a general parser abstraction.

## Decision Drivers

- Deterministic logical-event boundaries for incident evidence
- Bounded memory for arbitrarily large files, lines, events, and stack traces
- Exact source-coordinate traceability across one snapshot generation
- Strict preservation of missing-timezone semantics and arbitrary bytes
- Reuse by core and a future CLI without Tauri, React, or async dependencies
- Stable built-in grammars that do not drift with framework defaults
- Explicit cancellation and terminal-failure behavior for long scans
- Avoidance of speculative parser frameworks and configuration DSLs

## Considered Options

### Implement Java parsing directly in `faultsift-core`

This avoids one crate initially, but mixes Java grammar, streaming state machines, and source-coordinate mechanics with future orchestration, Pattern, and Timeline behavior. It weakens dependency and review boundaries.

### Create a focused `faultsift-java-parser` crate

This gives Java event parsing one safe-Rust boundary above Line Access, keeps source and newline behavior delegated to established lower layers, and allows core to orchestrate parsed events without owning parser mechanics.

### Create a generic parser framework first

A shared `faultsift-parser` crate, parser trait, registry, plugin system, or pattern DSL could support hypothetical future formats, but no second parser currently proves a common contract. It would make M3 solve extension and configuration problems that are not approved product requirements.

## Decision

Choose a focused future `faultsift-java-parser` crate with explicit built-in profiles, coordinate-first fixed-size events, topology-preserving malformed-header detection, and a synchronous pull-based finalized-event cursor.

### Physical architecture

The approved dependency direction is:

```text
faultsift-core
      ↓
faultsift-java-parser
      ↓
faultsift-line-access
      ↓
faultsift-file-access
```

`faultsift-java-parser` does not depend on `faultsift-core`, Tauri, React, an async runtime, Pattern, Timeline, Search, or AI code. It consumes `PhysicalLineCursor` and does not reproduce File Access or Line Access behavior. All Java parser production code is safe Rust.

No generic `faultsift-parser`, parser trait, plugin registry, format DSL, or dynamic dispatch layer is created. A shared abstraction remains deferred until a second real parser demonstrates a stable common contract.

### Explicit frozen profiles

The first built-in profile set is:

- `SpringBootModern`
- `SpringBootClassic`
- `LogbackDateThreadLevelLogger`
- `Log4j2DateThreadLevelLogger`

These names denote FaultSift-frozen byte grammars, not all framework output or a promise to follow a framework's evolving default pattern. Parser construction requires an explicit profile. A product adapter may preselect a profile before construction, but Parser Core has no implicit profile default.

M3 does not provide automatic detection, confidence scoring, mixed-profile parsing, mid-stream switching, caller-defined regular expressions, PatternLayout parsing, or user-defined grammar. Changing profiles discards parser state, creates a new parser, and restarts from a deterministic source boundary; the initial contract reparses from the file start.

### Header recognition and logical-event boundaries

For every physical line, the selected profile performs one shared progression:

```text
structural shell recognition
        ↓
field-coordinate extraction
        ↓
profile-specific semantic validation
```

A semantic-valid shell is a `Parsed` header. A shell whose complete topology remains present and whose fields can still be split uniquely, but whose field semantics are invalid, is a `MalformedHeader`. Semantic failures are represented by a fixed-size `HeaderFieldErrors` bitset.

Framing damage, missing separators or brackets, shifted field positions, reordered fields, or an ambiguous field boundary is not a malformed-header candidate. It remains continuation or fallback content. Header recognition does not use fuzzy matching, confidence, anchor counts, timestamp-prefix guesses, or attempts across multiple profiles.

Only a strict full header or a topology-preserving malformed header begins a new logical event. Every other physical line continues the current event. Content before the first recognized header forms one prefix `Fallback` event, and an entire file with no recognized header forms one fallback event. Stack-trace syntax never starts or ends a logical event.

### Coordinate-first fixed-size event model

One `JavaLogEvent` schema represents `Parsed`, `MalformedHeader`, and `Fallback` classifications. It contains:

- the selected profile;
- `SnapshotGeneration`;
- a zero-based half-open physical `LineRange`;
- the complete physical `ByteRange`;
- optional `HeaderMetadata`;
- a fixed-size `ExceptionSummary`.

Parsed and malformed headers share one fixed schema. Reliably located field ranges remain available in a malformed header; a successfully interpreted field retains its parsed value, while an invalid field has no parsed value and has its bit set in `HeaderFieldErrors`. Fallback events have no `HeaderMetadata`.

Events do not own complete text and do not retain per-line or per-frame collections. In particular, the model contains no whole-event or whole-message `String`, `Vec<String>`, `Vec<LineDescriptor>`, `Vec<Frame>`, `Vec<Cause>`, or equivalent unbounded structure. Rust struct layout and size are implementation details, not a persistence or wire format.

### Timestamp meaning

Header metadata preserves the timestamp source `ByteRange`, parsed local date and time components, fractional value and original precision, and one of:

- `ExplicitOffset`
- `UnspecifiedTimezone`

Only `ExplicitOffset` permits an absolute instant. Missing timezone information is never inferred from the machine or OS timezone, file modification time, file path, locale, current date, or an implicit UTC default. Source order remains defined by event coordinates; timestamps do not reorder evidence.

### Message source

Parsed and malformed headers use a fixed-size `MessageSource` containing:

- `header_content_range`, excluding header framing and terminator;
- `continuation_line_range`, covering every physical line after the header in the event;
- `evidence_byte_range`, from the first header message byte through the event's complete physical end.

The evidence range is raw physical evidence and may include original LF/CRLF terminators and blank lines. It is not a normalized semantic string. Fallback evidence is represented directly by the event's line and physical byte ranges and has no fabricated `MessageSource`.

### Fixed-size exception summary

Exception analysis uses strict line-start byte grammar and a fixed-size O(1) state machine. `ExceptionSummary` records `None`, `Recognized`, or `Partial`; coordinates for the first primary block, primary class/message/first frame, and deepest primary cause class/message/first frame; checked `u64` counters; and fixed flags.

It does not build frame, cause, suppressed, or nesting collections. Suppressed or nested content cannot replace the deepest primary cause. Later independent exception blocks are represented only by a checked count and flag. Exception recognition may classify evidence within an event but never changes the event boundary.

### Pull-based streaming and lifecycle

`JavaLogParser` owns a `PhysicalLineCursor` and exposes finalized events through `next_event()` and a controlled equivalent such as `next_event_with_control(...)`. It is synchronous, single-threaded, single-owner, single-pass, independent of `LineIndex`, and retains at most one fixed-size recognized-header lookahead. It does not expose `parse_file() -> Vec<JavaLogEvent>`, an async stream, or callback event delivery as its primary contract.

The parser lifecycle is `Active`, `Exhausted`, `Failed`, or `Cancelled`. Control is checked at every delivered line-content chunk and at completed physical lines that delivered no content chunk. Cancellation returns no incomplete current event, is terminal, and has no resume state; events finalized earlier remain valid. Source, stale-snapshot, read, coordinate-overflow, counter-overflow, or invariant failures likewise return no partial event and terminally fail the parser.

### Byte-oriented selective interpretation

The parser never decodes a complete physical line, header, message, event, or fallback region as UTF-8 and never creates a lossy replacement string. Arbitrary bytes, invalid UTF-8, and NUL remain addressable as source evidence. Only fields whose selected profile defines ASCII semantics are validated as ASCII. Opaque bracket fields, messages, and evidence remain byte ranges. There is no global decode error.

### Bounded working memory

Parser-owned working memory is bounded by:

```text
O(
    line scan chunk
  + fixed header parser state
  + fixed current-event metadata
  + fixed exception state
  + fixed header lookahead
)
```

It is independent of file size, logical-event size, physical-line count, thread/logger/message length, stack-frame count, and emitted-event count. Consumers decide whether and how to retain finalized event metadata.

## Consequences

### Positive

- Event construction remains bounded for huge messages, fallback regions, and stack traces.
- Every result remains traceable to exact bytes and physical lines in one snapshot generation.
- Strict profile selection and topology rules make behavior deterministic and testable.
- Java parsing can evolve independently without polluting core orchestration or lower-level newline behavior.
- Invalid text bytes do not destroy evidence or force whole-input decoding.

### Negative

- A severely framing-damaged real header can be conservatively attached to the preceding event.
- Small changes to an application's configured log pattern require another frozen profile rather than permissive matching.
- A single huge event or whole-file fallback cannot be finalized until the next header or EOF, so one pull call may perform substantial work before returning.
- Fixed summaries intentionally omit complete exception trees and normalized message conveniences.

### Neutral or Follow-up

- The first implementation task creates the real crate and its scoped `AGENTS.md`; this architecture-only change creates neither.
- Profile auto-detection, mixed-profile files, custom patterns, persistence, async execution, indexing of events, Pattern, Timeline, Search, UI, and AI remain separate future decisions.
- A reproducible parser benchmark establishes overhead and memory evidence without approving hard performance thresholds or semantic optimizations.

## Validation

Implementation tasks must verify strict grammar recognition and topology-preserving malformed cases for all four profiles; exact generation, line, byte, field, message, and exception coordinates; LF/CRLF and final-unterminated inputs; arbitrary bytes; chunk splits at every structural boundary; extremely long lines and events; source mutation and stale behavior; cancellation; checked arithmetic; stable terminal lifecycle; and memory independent of input/event/frame counts.

The benchmark baseline must compare parser work with `PhysicalLineCursor` under reproducible representative and pathological workloads, report logical memory evidence and available process observations separately, and establish no unapproved absolute threshold.

## References

- `docs/PRODUCT.md`
- `docs/ARCHITECTURE.md`
- `docs/ROADMAP.md`
- [ADR-0003: Large File Byte Access Strategy](0003-large-file-byte-access-strategy.md)
- [ADR-0004: Physical Line Access and Adaptive Sparse Index](0004-physical-line-access-and-adaptive-sparse-index.md)
- Approved M3 Java Parsing planner design, 2026-09-03

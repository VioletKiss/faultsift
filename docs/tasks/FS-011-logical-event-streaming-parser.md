# FS-011: Logical Event Streaming Parser

- Status: Completed — 2026-12-11
- Owner: Unassigned
- Related ADRs: ADR-0003, ADR-0004, ADR-0005
- Roadmap stage: M3 — Java Parsing

## Goal

Implement a bounded-memory pull parser that owns `PhysicalLineCursor` and emits one finalized coordinate-first Java logical event at a time with deterministic fallback, lookahead, cancellation, and terminal lifecycle behavior.

## Context

FS-010 provides the Java parser crate, fixed event/header model, and incremental classification of one physical line under an explicit profile. This task composes that classifier with the completed Line Access cursor so that headers delimit multiline events while all other physical lines remain continuation evidence. Exception metadata remains empty until FS-012 and cannot affect the event boundary.

## In Scope

- implement `JavaLogParser` construction with an explicit `JavaLogProfile` and ownership of one `PhysicalLineCursor`;
- implement pull-based `next_event()` and `next_event_with_control(...)` behavior that returns only finalized `JavaLogEvent` values;
- maintain at most one fixed-size recognized-header lookahead when the next header finalizes the current event;
- aggregate exact generation, half-open physical `LineRange`, and complete physical `ByteRange` coordinates without retaining physical lines;
- form one prefix `Fallback` event for content before the first recognized header and one whole-file fallback event when no header exists;
- treat only strict parsed headers and topology-preserving malformed headers as event boundaries;
- attach every other physical line, including blanks, arbitrary output, framing-damaged header-like lines, and stack-trace syntax, to the current event;
- construct fixed-size `MessageSource` coordinates for parsed and malformed events and leave fallback header/message metadata absent;
- implement parser states `Active`, `Exhausted`, `Failed`, and `Cancelled` with stable behavior after each terminal state;
- check caller control at every delivered `LineContentChunk` and at each completed line that delivered no content chunk;
- propagate source, stale-snapshot, read, coordinate-overflow, counter-overflow, and invariant failures without returning the current incomplete event;
- add focused event-boundary, coordinate, lifecycle, cancellation, source-mutation, huge-event, and chunk-size-equivalence tests.

## Out of Scope

- recognizing or populating exception metadata beyond the fixed empty summary established by FS-010;
- changing any profile shell, field grammar, timestamp semantics, or malformed-header classification approved in FS-010;
- returning partial events, checkpoints, resume tokens, profile switching in place, event migration, or incremental reparse caches;
- `parse_file() -> Vec<JavaLogEvent>`, accumulation of event history, an Iterator as the primary contract, callback event delivery as the primary contract, async streams, worker threads, or parallel parsing;
- dependency on `LineIndex` or a second physical-newline scanner;
- automatic profile detection, mixed-profile segmentation, dynamic grammar, or fallback-rate-driven switching;
- exception trees, Pattern, Timeline, Search, event persistence/indexing, Tauri IPC, React UI, CLI commands, AI, or benchmark tuning.

## Dependencies

- FS-010 — Java Parser Foundation and Header Profiles
- FS-006 — Physical Line Scanner and Cursor, completed
- [ADR-0005: Java Log Parser Boundary and Streaming Event Model](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md), accepted

## Technical Constraints

- Source order is defined only by physical coordinates. The parser never reorders events by timestamp, including equal, decreasing, corrected, or unspecified-timezone values.
- Event boundaries are exclusively parsed or topology-preserving malformed headers. Stack frames, `Caused by:`, `Suppressed:`, omission markers, blanks, invalid bytes, and arbitrary application output cannot start or end an event.
- Event physical ranges begin at the first physical line start and end at the last included physical line end, preserving the final terminator when present.
- `MessageSource::header_content_range` excludes header framing and terminator; `continuation_line_range` is exactly `[header_line + 1, event.line_range.end)`; `evidence_byte_range` starts at the header message byte and ends at the event physical range end.
- Semantic message emptiness is determined by empty header content plus an empty continuation line range, not by the raw evidence range, which may contain a terminator.
- Fallback has no fabricated `HeaderMetadata` or `MessageSource`; its event line and physical ranges are the evidence.
- Parser working memory is bounded by the Line Access scan chunk, fixed classifier/current-event state, fixed empty exception summary, and one fixed-size header lookahead. It is independent of event byte length, line count, and emitted-event count.
- The parser does not hold `LineDescriptor`, byte-range, string, or content-chunk collections for continuation lines.
- Control is infallible and checked within every non-empty content chunk callback. A completed empty line receives a check even though Line Access delivered no chunk.
- Cancellation terminally consumes the parser state, returns no current incomplete event, does not create resumable state, and does not invalidate previously returned events.
- A source or internal fatal error is terminal. Subsequent calls return a stable terminal result; exhausted calls remain `Ok(None)`.
- Every coordinate extension and physical-line counter operation uses checked `u64` arithmetic and requires one matching generation.
- Profile changes require a new cursor/parser and a scan from the file start; no setter or mutable grammar API is allowed.

## Acceptance Criteria

- [x] `JavaLogParser` requires an explicit profile and owns the supplied `PhysicalLineCursor` without depending on `LineIndex`.
- [x] `next_event()` emits exactly one finalized event per call in source order and returns stable `Ok(None)` after EOF exhaustion.
- [x] A recognized next header finalizes the preceding event while retaining only fixed-size metadata for the new event's header.
- [x] Full and malformed headers both split events, while every topology-damaged or unrecognized physical line remains continuation or prefix fallback content.
- [x] Prefix content is one fallback event, a no-header file is one fallback event, and an empty file emits no event.
- [x] Every emitted event has exact generation, line, and physical byte ranges; parsed and malformed events have consistent `MessageSource` coordinates and fallback does not.
- [x] A single event containing an extremely long line, millions of continuation lines, or a whole-file fallback does not make parser-owned memory grow with event size or line count.
- [x] Cancellation is observed at every non-empty content chunk and empty completed line, returns no incomplete event, and leaves the parser stably cancelled.
- [x] Stale/source/read/overflow/invariant failures return no incomplete event and leave the parser in a stable failed state; earlier finalized events remain valid metadata.
- [x] Results are identical across supported scan chunk sizes, including one-byte chunks, for the same snapshot and selected profile.
- [x] No exception recognition, profile inference, event collection, async runtime, parser framework, persistence, Pattern, Timeline, Search, UI, or AI behavior is introduced.

## Test Cases

- Parse two valid headers with continuation lines and verify the first event is returned only after the second header is fully recognized, with exact lookahead behavior.
- Repeat with a topology-preserving malformed header between valid headers and assert three correctly classified events.
- Place timestamp-like or otherwise header-looking lines with missing `---`, bracket, colon, spacing, or logger framing between headers and verify they remain continuation.
- Verify one prefix fallback containing multiple ordinary and blank lines, followed by parsed and malformed events.
- Verify an empty file, a one-line no-header file, and a large no-header file with LF, CRLF, and final unterminated content.
- Verify empty header message with LF or CRLF has an empty semantic message even though raw evidence includes the terminator; verify multiline message ranges preserve all physical terminators.
- Verify arbitrary bytes, invalid UTF-8, and NUL in continuation and fallback content preserve exact coordinates.
- Stream an event with a line much larger than both Line Access scan chunk and File Access view limits, plus a synthetic many-line event, and observe bounded retained parser state.
- Compare every event field under one-byte and normal scan chunks, including headers and delimiters split across chunk boundaries.
- Cancel in the middle of a huge physical line and after an empty line; verify no partial event and stable cancelled behavior on later calls.
- Mark or cause the bound snapshot to become stale after at least one returned event and verify the next incomplete event is not returned and later calls remain failed.
- Exercise checked line/byte range helpers beyond 4 GiB and explicit overflow paths without creating an in-memory multi-GB fixture.
- Verify timestamps that move backward or are equal do not change source emission order.

## Verification

Run from the repository root:

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test -p faultsift-java-parser
cargo test --workspace
cargo tree -p faultsift-java-parser --edges normal
rg -n '\bunsafe\s+(fn|trait|impl|extern)|\bunsafe\s*\{' crates/faultsift-java-parser --glob '*.rs'
git diff --check
```

Inspect the parser state and tests to confirm only one current event and one fixed-size header lookahead are retained, all LF/CRLF knowledge comes from Line Access descriptors, and no API returns or stores an event collection. Required Windows and Ubuntu CI must pass for the exact pushed commit.

## Implementation and Local Evidence

- Branch: `feature/fs-011-logical-event-streaming-parser`, based on the completed FS-010 tip `dd524a58567c9274959a7624697cb7912ac8f2ba` because FS-010 is not yet integrated into `main`.
- Public API: `JavaLogParser::new(profile, cursor)`, `next_event()`, `next_event_with_control(...)`, `profile()`, `generation()`, and `state()`. Control is an infallible `FnMut() -> ParserControl`; terminal calls neither read nor invoke control. The initial error preserves its lower-layer source; later failed calls return `JavaParserError::Failed`.
- Boundary, fallback, message-coordinate, and chunk-equivalence coverage exercises all four profiles with chunks of 1, 2, 7, 31, 64, and 4096 bytes. Lifecycle tests cover cancelled lookahead, content-free lines, truncated/explicitly stale sources, stale transitions inside control, and a consumed-cursor invariant failure.
- Fixed-block fixtures stream a 4 MiB physical line and 2,097,152 blank continuation lines for both parsed and whole-file fallback events. Production source inspection confirms only a fixed classifier, one current event, one fixed header lookahead, counters, and the cursor's configured scan buffer; no retained line/event collection exists. This is logical memory evidence, not an allocator or RSS benchmark. Checked helpers cover coordinates beyond 4 GiB, `u64::MAX`, overflow, mismatched generations, and noncontiguous coordinates.
- Local Windows verification: `cargo fmt --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings`, `cargo test -p faultsift-java-parser` (28 passed), `cargo test --workspace`, `cargo tree -p faultsift-java-parser --edges normal`, and `git diff --check` passed. The prescribed unsafe scan found no matches (expected exit code 1). Cargo commands use the installed toolchain through `rtk`, with a session-only PATH adjustment; no machine-local configuration is committed.
- The applicable root and `crates/AGENTS.md` instructions were present locally but ignored. Anchored `.gitignore` exceptions track these existing governance files as required by the repository's pre-commit rules, with whitespace-only cleanup and no instruction changes or force-adding.
- No dependencies were added or removed. No accepted ADR decision changed. Independent `faultsift-review` verdict before push: `PASS_WITH_WARNINGS`, no Blocking issues; at review time the sole remaining evidence gap was exact pushed-commit Windows/Ubuntu CI, resolved below. The initially reported governance-file trailing whitespace was corrected and independently rechecked with `git diff --cached --check` before this verdict.

## Completion Evidence

- Implementation commit: `870e26d57bc538db3673565b130dcd10dbcb0989`, pushed to `feature/fs-011-logical-event-streaming-parser`.
- Exact-commit [CI run 48761436223](https://github.com/VioletKiss/faultsift/actions/runs/48761436223): completed successfully. Required [Windows Rust](https://github.com/VioletKiss/faultsift/actions/runs/48761436223/job/149902102330), [Ubuntu Rust](https://github.com/VioletKiss/faultsift/actions/runs/48761436223/job/149902101794), and [Frontend quality](https://github.com/VioletKiss/faultsift/actions/runs/48761436223/job/149902102126) jobs all passed. This closes the independent review's sole remaining CI evidence warning.
- Final independent review: `PASS`, after independently verifying the implementation commit's CI and reviewing the completion-documentation diff; no Blocking issues or warnings remain.
- Changed files: `.gitignore`, `AGENTS.md`, `crates/AGENTS.md`, Java Parser `src/parser.rs`, `src/lib.rs`, `src/model.rs`, `tests/events.rs`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, and this task contract.
- Remaining risks: no unresolved correctness findings or open decisions. Memory evidence is structural and functional; allocator/RSS benchmarking remains FS-013. Exception recognition remains FS-012. Integration into `main` requires explicit user approval.

## Expected Files

- focused additions under `crates/faultsift-java-parser/src/` for parser state, event aggregation, message coordinates, lifecycle, control, and errors;
- focused additions under `crates/faultsift-java-parser/tests/` for logical boundaries, fallback, source coordinates, huge events, cancellation, stale failures, and chunk equivalence;
- `crates/faultsift-java-parser/src/lib.rs` only for the focused public API exports required by this task.

No Line Access implementation, File Access implementation, core orchestration, benchmark result, persistence, desktop, UI, or AI file is expected.

## Risks

- Returning an event before the next header is fully classified can split continuation content or require unsafe rollback.
- Holding bytes for lookahead instead of fixed metadata can make memory depend on header length.
- Empty lines deliver no content chunk, so cancellation can become unresponsive unless completed-line checks are explicit.
- Treating framing-damaged header-like lines as malformed would violate the conservative event-boundary contract.
- A fallback-only file delays its single result until EOF; cancellation must remain responsive during that scan.

## Open Questions

None. Exact method signatures may follow repository conventions only if they preserve explicit profile construction, pull-based finalized events, infallible control, and terminal lifecycle semantics.

## Review Focus

- finalized-event timing and one-header fixed-size lookahead;
- strict boundary behavior versus conservative continuation and prefix fallback;
- exact event and `MessageSource` coordinates across LF, CRLF, empty messages, and EOF;
- bounded memory for huge lines, huge events, and whole-file fallback;
- cancellation checkpoints and stable exhausted/failed/cancelled states;
- source-generation and stale propagation without partial event return;
- absence of LineIndex dependency, newline duplication, exception logic, event accumulation, async, persistence, or later product scope.

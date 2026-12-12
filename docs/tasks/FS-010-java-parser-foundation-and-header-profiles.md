# FS-010: Java Parser Foundation and Header Profiles

- Status: Completed — 2026-12-11
- Owner: Unassigned
- Related ADRs: ADR-0003, ADR-0004, ADR-0005
- Roadmap stage: M3 — Java Parsing

## Goal

Create the real `faultsift-java-parser` crate with its fixed coordinate-first public data model and incremental strict header recognition for all four approved built-in Java log profiles.

## Context

[ADR-0005](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md) establishes a focused safe-Rust Java parser layer above `faultsift-line-access`. This first M3 task creates that physical boundary and proves that a header can be classified and its fields located directly from borrowed `LineContentChunk` values without owning a complete physical line. Logical multiline event aggregation and exception recognition remain later tasks.

## In Scope

- add `crates/faultsift-java-parser` as a real workspace crate depending on `faultsift-line-access` and, only for shared coordinate types already exposed through the approved lower-layer contract, `faultsift-file-access`;
- add the crate-scoped `AGENTS.md` with the approved Java-only, explicit-profile, coordinate-first, bounded-memory, safe-Rust, and no-newline-reimplementation rules;
- define the fixed public model foundation for `JavaLogProfile`, `JavaLogEvent`, event classification, `LogLevel`, parsed timestamp and timezone status, located parsed fields, `HeaderMetadata`, `HeaderFieldErrors`, `MessageSource`, and the fixed `ExceptionSummary` schema that later tasks populate;
- keep Rust struct layout an implementation detail rather than a persistence, wire, or IPC format;
- implement chunk-aware structural shell recognition, absolute field-coordinate extraction, and profile-specific semantic validation without collecting a complete header line;
- distinguish strict `Parsed` headers, topology-preserving `MalformedHeader` candidates, and non-header physical lines at the physical-line classification layer used by FS-011;
- implement the four frozen profiles: `SpringBootModern`, `SpringBootClassic`, `LogbackDateThreadLevelLogger`, and `Log4j2DateThreadLevelLogger`;
- preserve independently valid parsed timestamp and level values and reliable field ranges when another field is malformed;
- validate only profile-defined ASCII semantic fields while retaining opaque bracket and message bytes by coordinates;
- add focused grammar, chunk-boundary, malformed-topology, arbitrary-byte, timestamp, field-range, and fixed-metadata tests.

## Out of Scope

- `JavaLogParser`, `next_event`, logical multiline event aggregation, prefix fallback aggregation, finalized-event lookahead, parser cancellation, or terminal parser lifecycle;
- exception syntax recognition or population of exception summary fields beyond defining the approved fixed schema and its empty state;
- parser benchmarks or performance tuning;
- creation of a generic parser crate, parser trait, plugin registry, format registry, or dynamic dispatch framework;
- profile auto-detection, confidence scoring, mixed-profile files, mid-stream switching, or caller-defined regular expressions;
- Logback or Log4j2 PatternLayout parsing, Spring configuration-file parsing, property substitution, or dynamic grammar;
- persistence, event indexes, Pattern, Timeline, Search, Tauri IPC, React UI, CLI commands, AI, or async execution.

## Dependencies

- FS-006 — Physical Line Scanner and Cursor, completed
- [ADR-0004: Physical Line Access and Adaptive Sparse Index](../adr/0004-physical-line-access-and-adaptive-sparse-index.md), accepted
- [ADR-0005: Java Log Parser Boundary and Streaming Event Model](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md), accepted

## Technical Constraints

- The dependency direction is `faultsift-core -> faultsift-java-parser -> faultsift-line-access -> faultsift-file-access`; this crate must not depend on `faultsift-core`, Tauri, React, an async runtime, or later analysis layers.
- All production code in this crate is safe Rust. The audited File Access FFI exceptions do not extend to Java Parser.
- Header parsing consumes ordered borrowed `LineContentChunk` values and absolute ranges from one completed `LineDescriptor`. It must not request or allocate a complete `String`, `Vec<u8>`, line-sized buffer, or collection of chunks.
- Structural shell recognition precedes semantic validation. Only a complete and uniquely split profile shell can be malformed; missing or shifted framing is a non-header rather than a guessed boundary.
- `HeaderFieldErrors` is fixed-size. It must not contain dynamic strings or an error collection.
- All source coordinates belong to the same `SnapshotGeneration`, use checked `u64` arithmetic, and remain valid beyond 4 GiB.
- `SpringBootModern` uses `YYYY-MM-DD'T'HH:mm:ss.SSSZ` or `YYYY-MM-DD'T'HH:mm:ss.SSS±HH:MM`, a right-aligned 5-byte level, required context/PID/application/thread slots, `---`, and a non-empty ASCII logger padded with ASCII spaces to a 40-byte column before exact `" : "` framing.
- `SpringBootClassic` uses `YYYY-MM-DD HH:mm:ss.SSS`, a right-aligned 5-byte level, required PID, `---`, variable-width bracketed thread, and the same 40-byte logger column plus exact `" : "` framing. It does not accept console-specific thread width or ANSI bytes.
- `LogbackDateThreadLevelLogger` uses `YYYY-MM-DD HH:mm:ss,SSS [THREAD] LEVEL_FIELD LOGGER - MESSAGE`, a left-aligned 5-byte level, and only `TRACE`, `DEBUG`, `INFO`, `WARN`, and `ERROR`.
- `Log4j2DateThreadLevelLogger` uses the same shell with a dot millisecond separator and additionally permits `FATAL`; `ALL` and `OFF` are invalid event levels.
- Profile level sets remain independent from the variants present in the shared `LogLevel` enum.
- Timestamps without an offset remain `UnspecifiedTimezone`; only an explicit offset can yield an absolute instant. No machine, OS, path, locale, file-time, current-date, or implicit UTC inference is allowed.
- Opaque bracket content and message bytes may contain invalid UTF-8 and NUL. No whole-line decode, lossy string, or global decode error is permitted.
- Long bracket fields and variable-width logger fields require incremental delimiter state. Fixed grammar tokens may use only bounded token state.

## Acceptance Criteria

- [x] The workspace contains a real `faultsift-java-parser` crate and scoped `AGENTS.md`, and its normal dependency graph points only to the approved lower layers.
- [x] Public profile and fixed metadata types represent every ADR-0005 field without owning complete event, message, line, frame, or cause text and without freezing Rust layout as persistence.
- [x] Every approved valid header for each of the four profiles is classified as parsed with exact generation-tagged field ranges and correct profile-specific timestamp and level values.
- [x] A complete uniquely split shell with one or more semantic field failures is classified as malformed, retains reliable ranges and successful parsed fields, and sets only the corresponding fixed error bits.
- [x] Missing brackets, separators, exact spaces, required slots, logger-column framing, or otherwise ambiguous topology is classified as non-header rather than malformed.
- [x] Header results are identical when every grammar token and delimiter is divided across different content-chunk boundaries, including one-byte chunks.
- [x] Header parsing retains bounded state for extremely long thread, context, application, logger, and message content and never materializes the complete physical line.
- [x] Timestamp tests prove profile-specific punctuation, precision, timezone status, invalid calendar/offset rejection, and absolute-instant availability only for explicit offsets.
- [x] Invalid UTF-8 and NUL in opaque fields or messages preserve exact ranges and do not produce a global decode failure.
- [x] The crate contains no unsafe Rust, generic parser framework, auto-detection, dynamic grammar, multiline event aggregation, exception recognition, benchmark, persistence, UI, or later analysis behavior.

## Frozen Grammar Reference

The following expands the already approved 2026-09-03 M3 design (chat: “设计 M3 Java Parsing”); it does not track current framework defaults. `SP` is one ASCII space. Bracket contents are opaque bytes up to the first closing `]`, may be empty, and have no imposed length limit.

```text
SpringBootModern:
TIMESTAMP SP LEVEL_FIELD SP "[" CONTEXT "]" SP PID SP "---" SP
"[" APPLICATION "]" SP "[" THREAD "]" SP LOGGER_COLUMN " : " MESSAGE

SpringBootClassic:
TIMESTAMP SP LEVEL_FIELD SP PID SP "---" SP
"[" THREAD "]" SP LOGGER_COLUMN " : " MESSAGE

LogbackDateThreadLevelLogger / Log4j2DateThreadLevelLogger:
TIMESTAMP SP "[" THREAD "]" SP LEVEL_FIELD SP LOGGER " - " MESSAGE
```

- Spring level slots are right-aligned five-byte tokens; Logback/Log4j2 slots are left-aligned. Located valid level ranges exclude alignment padding; an invalid token retains the whole slot.
- Spring logger columns have exactly 40 bytes. A non-empty ASCII logger token precedes only ASCII-space right padding; the located logger range excludes trailing spaces. Controls, ANSI escapes, non-ASCII bytes, or non-padding bytes after the first padding space are field failures when the complete column/framing remains present.
- Other logger fields are non-empty opaque byte ranges with no 36-byte ceiling, Java class-name check, or UTF-8 requirement. Their first exact `" - "` delimiter ends the logger; everything after it is message evidence, including further delimiter sequences. No intended alternate split is inferred.
- PID is validated lexically as one or more ASCII digits; it is retained only as coordinates, so a digit string longer than a machine integer is not numeric overflow.
- Timestamp slots retain their exact punctuation and width (23 bytes without offset, 24 with `Z`, 29 with signed offset). Invalid digits or calendar/time/offset values in those slots are semantic failures; changed punctuation, precision, or field alignment is framing damage. Fractions have exactly three digits. Calendar interpretation is proleptic Gregorian for four-digit years; offset magnitudes must be below 24 hours with minutes below 60. Timestamp conversion never queries a timezone.
- Physical-line classification returns header-only `MessageSource`: continuation range `[header_line + 1, header_line + 1)` and evidence ending at the descriptor's physical end. FS-011 extends these coordinates when it assembles finalized events.

## Test Cases

- Parse representative valid and empty-message headers for all four profiles and assert exact timestamp, level, optional-field, logger, and message-start byte ranges.
- Exercise every legal profile-specific level field, including right versus left padding, Log4j2 `FATAL`, and rejection of `FATAL`, `ALL`, or `OFF` where not approved.
- Validate leap dates, invalid calendar dates, invalid times, exact three-digit fractions, `Z`, valid and invalid numeric offsets, and unspecified-timezone behavior.
- Mutate each semantic field while leaving its complete shell intact and verify the precise combined `HeaderFieldErrors` bitset plus independent valid-field retention.
- Remove or alter each required bracket, ASCII framing space, `---`, colon, logger width, or `" - "` delimiter and verify non-header classification.
- Split valid and malformed headers immediately before, within, and after every fixed token; repeat with one-byte content chunks and compare exact results.
- Stream a header containing a thread/context/application or Logback/Log4j logger much larger than the scan chunk and verify constant parser state and exact coordinates.
- Include invalid UTF-8 and NUL in opaque bracket fields and messages; include invalid bytes in ASCII-required fields and verify only field-specific failure.
- Exercise empty bracket content as a present zero-length range and distinguish it from an absent profile field.
- Exercise coordinates crossing 4 GiB through focused internal range tests without allocating a multi-GB header.

## Verification

Run from the repository root after this task creates the crate:

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test -p faultsift-java-parser
cargo test --workspace
cargo tree -p faultsift-java-parser --edges normal
rg -n '\bunsafe\s+(fn|trait|impl|extern)|\bunsafe\s*\{' crates/faultsift-java-parser --glob '*.rs'
git diff --check
```

Inspect the public API and focused tests to confirm that no full-line constructor or owned-text convenience bypasses the incremental parser and that no reverse dependency or later M3 behavior was introduced. Required Windows and Ubuntu CI must pass for the exact pushed commit.

## Expected Files

- root `Cargo.toml` workspace membership and `Cargo.lock` only as required;
- `crates/faultsift-java-parser/Cargo.toml`;
- `crates/faultsift-java-parser/AGENTS.md`;
- focused modules under `crates/faultsift-java-parser/src/` for public types, profiles, timestamp validation, header shell state, errors, and crate exports;
- focused tests under `crates/faultsift-java-parser/tests/` where integration-level API coverage is useful.

No core, Line Access implementation, File Access implementation, desktop, UI, benchmark-result, or persistence file is expected.

## Implementation Evidence — 2026-12-11

- Added `faultsift-java-parser` with scoped instructions, fixed metadata schemas, the four explicit header profiles, descriptor/generation checks, incremental shell recognition, independent semantic field validation, and timezone-preserving timestamp conversion.
- Added no third-party dependencies; normal dependencies are only the approved Line Access and File Access layers. The existing Windows bindings remain transitive File Access dependencies.
- Local verification passed: `cargo fmt --check`; `cargo clippy --workspace --all-targets --all-features -- -D warnings`; `cargo test -p faultsift-java-parser` (14 passed); `cargo test --workspace` (136 passed); and `cargo tree -p faultsift-java-parser --edges normal`.
- The required Rust unsafe search returned no matches, and `git diff --cached --check` passed for all new and changed files.
- Independent `faultsift-review`: final verdict `PASS`, no Blocking issues or review warnings. The initial pending-CI warning was resolved by independent verification of the full implementation SHA and all three successful jobs. The reviewer independently reran the 14 parser tests, inspected the complete implementation and contract, and re-reviewed the completion-only documentation diff.
- Implementation commit: `c16e36d27c443db3d35ef8cfbbed7ca627d83eec` on `feature/fs-010-java-parser-foundation-and-header-profiles`.
- Exact-commit [CI run #23](https://github.com/VioletKiss/faultsift/actions/runs/48755803696) succeeded: Frontend quality, [Rust Ubuntu](https://github.com/VioletKiss/faultsift/actions/runs/48755803696/job/149882812694), and [Rust Windows](https://github.com/VioletKiss/faultsift/actions/runs/48755803696/job/149882812641). Public run metadata was correlated with the full implementation SHA; the REST API was rate-limited.
- CI reports an existing Node.js 20 action-runtime deprecation warning; no verification was weakened. Action revision maintenance is outside FS-010.
- M3 remains incomplete. FS-011 through FS-013 have not started; there are no open FS-010 design decisions.

### Changed Files

- Workspace integration: `.gitignore`, `Cargo.toml`, `Cargo.lock`.
- Java parser: `crates/faultsift-java-parser/AGENTS.md`, `Cargo.toml`, `src/lib.rs`, `src/model.rs`, `src/header.rs`, `src/timestamp.rs`, and `tests/headers.rs`.
- Current status and approved design: `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/adr/README.md`, ADR-0005, and task contracts FS-010 through FS-013. The M3 design and later-task contracts already existed as approved uncommitted documents when FS-010 resumed; later-task code was not implemented.

## Risks

- A whole-line helper hidden behind a clean API would violate the memory contract despite correct functional tests.
- Independently implemented strict and malformed parsers can drift; one shell extraction path must feed semantic validation.
- Treating character count as byte width can corrupt the 40-byte logger-column contract.
- Leaking a date/time dependency's public types could unintentionally freeze a third-party API into the event contract.
- Permissive whitespace or alternative profile branches would weaken deterministic boundary behavior required by FS-011.

## Open Questions

None. Exact private module names and a private date/time implementation dependency may be selected only if they preserve the approved public semantics and dependency boundary.

## Review Focus

- exact byte-level grammar and profile-specific level/timestamp differences;
- one topology-preserving shell path followed by independent semantic validation;
- chunk-boundary invariance and absence of whole-line allocation or UTF-8 decoding;
- exact source coordinates, checked arithmetic, and independent malformed-field validity;
- fixed-size public metadata without persistence-layout claims;
- dependency direction, scoped rules, safe Rust, and strict absence of later M3 or product scope.

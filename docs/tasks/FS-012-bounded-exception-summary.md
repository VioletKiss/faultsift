# FS-012: Bounded Exception Summary

- Status: Completed (2026-12-12)
- Owner: Codex
- Related ADRs: ADR-0003, ADR-0004, ADR-0005
- Roadmap stage: M3 — Java Parsing

## Goal

Populate each Java logical event with a strict, coordinate-only, fixed-size exception summary without changing event boundaries or retaining frames, causes, suppressed blocks, or exception text collections.

## Context

FS-011 emits finalized Java events with exact source coordinates and an empty fixed `ExceptionSummary`. This task adds the bounded exception state machine approved by [ADR-0005](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md). Exception syntax classifies evidence inside an already determined event; it must never compete with profile headers or alter logical-event assembly.

## In Scope

- implement strict byte-oriented line-start recognition for primary throwable headers, `Exception in thread`, frames, primary `Caused by:`, indented `Suppressed:`, and common-frame omission markers;
- recognize throwable class tokens by the approved ASCII qualified/binary-name grammar without requiring `Exception`, `Error`, or `Throwable` suffixes or consulting a classpath;
- maintain the fixed state progression `NoBlock`, `Primary`, `PrimaryCause`, `SuppressedOrNested`, and `Closed` with no nesting stack;
- populate `ExceptionStatus::None`, `Recognized`, or `Partial` and the approved fixed flags;
- retain coordinates for the first primary exception block, primary class/message/first frame, and deepest primary cause class/message/first frame;
- use checked `u64` counters for recognized frames, primary causes, suppressed sections, omission markers, and additional independent exception blocks;
- ensure suppressed or nested causes do not replace the deepest primary cause while a later unindented primary cause does;
- count later independent strict primary blocks without retaining their detailed fields, frames, or counters;
- inspect only continuation lines for parsed and malformed-header events and all lines for fallback events;
- classify isolated strict exception syntax and malformed recognized markers as partial evidence without fabricating a primary throwable;
- add focused recognition, ownership, coordinate, state-transition, arbitrary-byte, counter, and event-boundary regression tests.

## Out of Scope

- any change to full-header, malformed-header, continuation, fallback, or EOF event boundaries;
- reparsing header message content as the first continuation line for parsed or malformed events;
- complete frame lists, cause trees, suppressed collections, nested throwable stacks, frame sampling, application-frame selection, package filtering, or source-code resolution;
- requiring class-name suffixes, class loading, reflection, classpath lookup, or validation that a token inherits from `Throwable`;
- parsing structured JSON exceptions, native crashes, Python/JavaScript stack traces, or arbitrary user-defined exception grammars;
- owned exception messages, preview strings, normalized text, UTF-8 replacement, or dynamic diagnostics;
- profile changes, automatic detection, dynamic patterns, async execution, persistence, Pattern, Timeline, Search, Tauri IPC, React UI, CLI commands, AI, or benchmark work.

## Dependencies

- FS-011 — Logical Event Streaming Parser
- [ADR-0005: Java Log Parser Boundary and Streaming Event Model](../adr/0005-java-log-parser-boundary-and-streaming-event-model.md), accepted

## Technical Constraints

- Exception recognition runs only within an event whose boundaries have already been determined by the selected header profile. Recognized or malformed exception syntax cannot finalize or split an event.
- Parsed and malformed events inspect `MessageSource::continuation_line_range` only. Fallback events may inspect their complete event line range.
- An unindented primary header is `<class>` or `<class>: <message>`. `Exception in thread "<thread>" <class>` and its optional exact message suffix are also primary headers.
- A class token is non-empty and contains only ASCII letters, digits, `_`, `$`, or `.` with no whitespace or colon. It need not have a throwable-related suffix.
- A frame begins with one or more ASCII spaces or tabs followed by exact `at `; its body remains opaque coordinate evidence.
- A primary cause begins with exact unindented `Caused by: `. An indented cause belongs to suppressed or nested evidence and cannot update deepest primary cause metadata.
- A suppressed section begins with indentation and exact `Suppressed: `. A common-frame marker begins with indentation and exact `... `, contains a checked decimal `u64`, and ends with exact ` more`.
- A new unindented primary cause updates the deepest primary cause and resets only that cause owner's first-frame candidate. Suppressed or nested frames may contribute to the recognized-frame count but cannot become primary/deepest representative frames.
- `omission_marker_count` counts recognized marker lines, not the numeric value embedded in a marker.
- The first primary block alone owns detailed coordinates and primary-block counters. A later independent primary block increments a checked count and flag only.
- A blank or ordinary non-exception line closes the active exception block but remains part of the containing logical event. EOF alone does not imply truncation.
- Invalid UTF-8, NUL, or arbitrary bytes in messages and frame bodies remain source evidence. Only fixed ASCII syntax and class tokens are selectively validated.
- Working memory is fixed-size and independent of frame, cause, suppressed, omission, line, and event length. Every counter and coordinate update is checked.

## Acceptance Criteria

- [x] Strict primary headers with and without `Exception`/`Error` suffixes produce recognized fixed summaries with exact primary class and optional message ranges.
- [x] `Exception in thread` headers locate thread, class, and optional message syntax without owning their text.
- [x] The first frame for the primary throwable and deepest primary cause is retained correctly while all recognized frames contribute to the checked primary-block count according to the approved ownership rules.
- [x] Unindented primary causes update deepest primary cause metadata; indented causes and suppressed sections never replace it.
- [x] Common-frame omission lines increment marker count once per valid marker regardless of embedded N, and malformed numeric/suffix syntax produces partial evidence and a fixed flag without dynamic diagnostics.
- [x] Only the first primary exception block retains detailed coordinates; later independent blocks affect only their checked count and presence flag.
- [x] Isolated frames, causes, suppressed sections, or omission markers can produce `Partial` without fabricating a primary class or primary block.
- [x] Ordinary or blank lines close exception recognition without ending the Java event, and later lines obey the approved additional-block behavior.
- [x] Parsed and malformed events ignore header-line message bytes for exception recognition, while fallback events may recognize a primary block beginning on their first line.
- [x] Exception recognition remains fixed-memory for very large stacks and cause/suppressed sequences and stores no frame, cause, nesting, string, or dynamic-error collection.
- [x] Invalid UTF-8 and NUL in opaque exception evidence preserve exact ranges and do not fail the containing event.
- [x] No profile grammar, event-boundary, parser lifecycle, persistence, later analysis, UI, or AI behavior changes.

## Test Cases

- Recognize primary classes such as `java.lang.Throwable`, `com.example.Problem`, binary names containing `$`, and valid no-suffix names; reject whitespace, colon, empty, and non-ASCII class-token bytes.
- Recognize primary headers with no message and with exact `: ` message framing, preserving empty or arbitrary-byte message ranges where the grammar permits.
- Recognize `Exception in thread "main" ...` and malformed variants without unbounded thread storage.
- Feed primary frames, multiple unindented causes, cause frames, indented nested causes, suppressed sections, suppressed frames, and omission markers; assert exact representative ranges, counters, and state transitions.
- Verify a suppressed cause after a primary cause does not replace deepest primary cause, and a later unindented cause does.
- Verify primary/deepest first-frame ownership and that later frames do not overwrite an earlier representative.
- Verify `... 0 more`, the maximum accepted `u64`, overflow, non-digit N, missing suffix, and extra bytes; count marker lines rather than N.
- Place blank and arbitrary ordinary lines after recognized evidence and verify closure without a logical-event split.
- Place a second and many later strict primary blocks in one event and verify fixed detailed metadata plus checked additional-block count only.
- Exercise isolated frame, cause, suppressed, and omission lines in parsed, malformed, and fallback events and verify partial status without fabricated fields.
- Put exception-looking text in a parsed header message and verify it is not inspected; put the same line first in fallback and verify the fallback rule.
- Stream a synthetic stack with a very large number of frames and causes from a bounded fixture generator and verify stable retained metadata.
- Include invalid UTF-8 and NUL in exception messages and frame bodies; split every marker across content chunks and compare exact results.
- Exercise counter and coordinate overflow helpers directly without constructing impractically large fixtures.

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

Inspect the state machine and finalized event tests to confirm exception syntax is downstream of event assembly, summary storage is fixed-size, and no frame/cause/suppressed collection or hidden text ownership exists. Required Windows and Ubuntu CI must pass for the exact pushed commit.

## Implementation and Local Evidence (2026-12-11 to 2026-12-12)

- Branch: `feature/fs-012-bounded-exception-summary`, based on completed FS-011 commit `6765fe2`; `origin/main` does not yet include the prerequisite FS-010/FS-011 work.
- `src/exception_line.rs` incrementally classifies borrowed bytes with fixed token state. It retains no thread, class, message, or frame text beyond nine bytes used to disambiguate reserved prefixes.
- `src/exception.rs` holds the five approved ownership states plus one additional-block activity bit. Only the first primary block owns coordinates and counters. Malformed throwable syntax makes subsequent frame ownership uncertain until a strict primary cause establishes a new owner. Malformed frames and omissions preserve the current owner.
- Parser header classification remains the sole event-boundary authority. Candidates from parsed and malformed header lines are discarded; fallback lines and continuation lines update the summary after assembly.
- Block byte ranges include physical terminators; class/message ranges exclude framing and terminators; representative frame ranges cover complete content including indentation.
- `tests/exceptions.rs` covers strict classes, optional/empty/arbitrary-byte messages, thread headers, ownership and cause resets, suppressed/nested isolation, omission validation, isolated/malformed evidence, ordinary/blank closure, 100 later blocks, and header-message exclusion for all four profiles. A complete mixed stack is compared across every scan chunk size from one byte through the fixture length.
- Streamed stress evidence covers one-MiB thread, message, and frame fields plus 100,000 cause/suppressed/nested groups (300,001 recognized frames). Opaque messages and frames preserve every non-newline byte. Unit tests cover counters at `u64::MAX` and exception coordinates crossing 4 GiB and reaching `u64::MAX`.
- Regression tests reproduce both initial review findings: ordinary words sharing a marker prefix close the active block, and malformed omissions and frames preserve the representative frame for the primary throwable or deepest primary cause.
- Existing event-boundary, cancellation, source mutation, stale, EOF, and huge-event tests pass with the new summaries. Only assertions requiring previously empty summaries were updated.
- Local verification passed: `cargo fmt --check`; `cargo clippy --workspace --all-targets --all-features -- -D warnings`; `cargo test -p faultsift-java-parser` (43 tests); `cargo test --workspace`; `cargo tree -p faultsift-java-parser --edges normal`; and `git diff --check`. The required unsafe search returned no matches. Cargo was invoked through its installed absolute executable path because this tool process omitted the Cargo directory from PATH.
- Dependencies added/removed: none. All production code remains safe Rust, with fixed metadata and no collections. Allocator/RSS and throughput benchmarks remain FS-013.
- Independent review initially found two blocking issues with ordinary prefix words and frame ownership. The reviewer verified the fixes and returned `PASS` with no remaining warnings.
- Implementation commit `d7d0becba9f6fc11909b879a32a1f63cc96d80cd` passed all three jobs in [GitHub Actions](https://github.com/VioletKiss/faultsift/actions/runs/48910471915): [Windows Rust](https://github.com/VioletKiss/faultsift/actions/runs/48910471915/job/150424221428), [Ubuntu Rust](https://github.com/VioletKiss/faultsift/actions/runs/48910471915/job/150424221170), and [Frontend quality](https://github.com/VioletKiss/faultsift/actions/runs/48910471915/job/150424220807).

## Expected Files

- focused modules under `crates/faultsift-java-parser/src/` for exception grammar, fixed state, summary updates, counters, and flags;
- focused tests under `crates/faultsift-java-parser/tests/` for primary/cause/suppressed/omission behavior, partial evidence, multiple blocks, arbitrary bytes, and event-boundary non-interference;
- `crates/faultsift-java-parser/src/lib.rs` only for approved fixed exception-summary exports.

No lower-layer implementation, profile expansion, core orchestration, benchmark result, persistence, desktop, UI, or AI file is expected.

## Risks

- Removing throwable-name suffix requirements intentionally allows some qualified ordinary text to resemble a primary header; strict line start and token grammar contain but cannot eliminate this metadata-only false-positive risk.
- A suppressed or nested cause can accidentally overwrite the deepest primary cause if indentation ownership is not explicit.
- Retaining all frames for later convenience would violate the central O(1) memory contract.
- Counting the numeric N from `... N more` instead of marker lines would silently change approved counter meaning.
- Feeding exception classification back into event assembly would violate ADR-0005 even if common stack traces still pass.

## Open Questions

None.

## Review Focus

- strict line-start byte grammar and no throwable-suffix requirement;
- state transitions among primary, primary-cause, suppressed/nested, closed, and additional blocks;
- representative-frame ownership and deepest-primary-cause behavior;
- exact coordinate/counter/flag semantics and checked overflow;
- fixed-size memory with arbitrary bytes and very large stacks;
- proof that exception syntax never changes profile recognition or logical-event boundaries;
- absence of trees, vectors, normalization, persistence, later analysis, UI, and AI scope.

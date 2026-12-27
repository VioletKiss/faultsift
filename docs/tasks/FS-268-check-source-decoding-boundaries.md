# FS-268: Check source decoding boundaries

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent a damaged highlight or annotation from changing decoded evidence and sending a selection to the wrong original bytes.

## Context

FS-238 checks clipped offsets, containment and order. FS-255 checks text notices against the page. Each annotated slice is decoded separately, while selection offsets refer to the entire decoded page. A boundary inside a multi-byte character or a single malformed UTF-8 chunk can add replacement characters before the user's selection even when all offsets are in bounds. Moving an endpoint would invent an unconfirmed annotation.

## In Scope

Confirm that each sample, Logger, message and exception class endpoint can safely split the returned page on both source commands. Reuse the existing retry path and the distinction between a continuation byte and a standalone invalid byte.

## Out of Scope

Parsing the source again, checking field semantics, changing page cuts, requiring well-formed UTF-8, rejecting absolute targets inside a character, new IPC or Rust behavior, extra reads, release work and large logs.

## Dependencies

FS-101 selection addressing, FS-221 unusable page recovery, FS-238 highlight checks, FS-255 text notices and verified FS-267.

## Technical Constraints

Use the existing validated notices and at most ten page-relative endpoints per reply. Avoid another decoding pass, an allocation per byte, new IPC or state and changes to opening feedback at 200 ms. Preserve exact decimal addresses and the maximum 8,195-byte adjusted page.

## Acceptance Criteria

- Reject a successful source_page or source_at_byte reply if any text slice starts or ends inside a valid UTF-8 scalar or within one malformed chunk. Include Last sample boundaries and both kinds of class. Hide unusable evidence even in hex mode.
- Accept page edges, adjacent ranges, complete multi-byte units, malformed prefixes and true standalone invalid continuations including bitmap entries. Byte navigation inside a unit remains valid.
- Preserve the original request until a manual retry, then recover the exact evidence, focus, target and selection mapping. No automatic read or additional request for a local action. Keep ordinary and stale response behavior intact.

## Test Cases

Both read paths, malformed and valid splits, supplementary characters, word boundaries and exact large offsets. Explicit retry, selection following a split and its byte address after recovery.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs268-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs268-recovery-1
git diff --check
```

Compare FS-267 and current WebView2 builds by altering one fulfilled response at a time on small Logback inputs. Check decoded text, selected byte, explicit retry, focus and invocation counts. Independently compare split decisions with whole-page and sliced decoding or an equivalent reference. Verify hashes, exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed on Windows. The previous version failed three of the four focused tests. The candidate passed all four, 653 frontend tests, 125 portable driver tests, the unchanged 207 navigation records and eight recovery checks. Initial formatting pointed out one line wrap, corrected before running the final checks.

A local differential check compared Rust utf8_chunks to decoding the whole page versus two slices with Node TextDecoder (ignoreBOM enabled). Both agreed on 272,242 cuts in 73,959 generated inputs, including all one- and two-byte strings, restricted UTF-8 cases, bitmap word boundaries and pages up to 8,195 bytes. Tested sample and annotation endpoints, both paths, adjacent classes, independent byte targets and exact large offsets. Across 5,040,272 usablePage checks per build FS-267 incorrectly accepted all 305,448 scalar splits and 121,368 malformed chunk splits. The candidate rejected all 426,816 and accepted all 4,613,456 expected successes.

Four WebView2 comparisons used 660, 691 and 960 pixel widths at height 520. Begin a Logback message with 界 or E2 82, then XYZABC and CRLF. For the absolute cases pad the message to offset 8192, use 🌐 or E2 82 before XYZABC and request 8193. Shift only the returned message start forward one byte on the first matching fulfilled response. Selecting X in the previous text view targeted Z or Y. All four bad replies now hide the page until one explicit retry with identical arguments. The restored reader regained focus and the two absolute jumps still targeted the interior byte. In text, Ctrl+Enter on X reached 58 hex at offsets 54, 53, 8196 and 8194 respectively without another command. A local driver counter was renamed after a naming collision before repeating all four baseline cases. Verified executable and input hashes and exclusive locks on the eight focused and sixteen navigation inputs. No large-log run.

## Expected Files

Desktop API, shared byte-boundary logic, App tests and this task.

## Risks

Rejecting standalone invalid bytes, trusting unvalidated bitmap entries, counting UTF-16 positions as bytes or blocking legitimate navigation to continuation bytes.

## Open Questions

None.

## Review Focus

All slice boundaries, malformed sequences, rollback to the retry state, page-local cost and accurate source selection after recovery.

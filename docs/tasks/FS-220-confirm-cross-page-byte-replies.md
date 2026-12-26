# FS-220: Confirm that a cross-page reply contains the requested byte

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the active investigation usable if a resolved source_at_byte request lacks the requested byte.

## Context

FS-066 lets the host locate an absolute byte, including across adjusted UTF-8 boundaries. SourcePanel currently accepts any fulfilled reply. A missing result can leave the pane waiting indefinitely. An unrelated page can send an undefined byte to the hex readout. These are injected transport faults. The ordinary Rust reader is expected to supply a matching page.

## In Scope

Check the located page envelope and byte payload once before publishing a source_at_byte result. Route a failed check through the existing transient read failure presentation and explicit retry. Cover direct input and shared consumers of this command.

## Out of Scope

Recomputing nominal page numbers, decoding or verifying the content against the file again, comprehensive validation of annotations or other commands, changing source_page, Rust, bridge schemas, polling, release work or new dependencies.

## Dependencies

Verified FS-219, FS-066 absolute byte navigation, FS-075 retry, FS-112 UTF-8 context, FS-117 focus ownership and the existing canonical decimal parser.

## Technical Constraints

The host chooses the signed relative page. Require a safe integer and a bounded, nonempty byte array (8 KiB plus up to three bytes of alignment) on a canonical decimal start. Check the half-open range against the absolute request and file size with exact integer arithmetic. Reject malformed payloads before rendering. No copy of the byte array, extra read or automatic retry. Never include rejected transport details in the message. Preserve genuine command rejections, stale session retirement and supersession.

## Acceptance Criteria

- A null reply, missing evidence, unsafe page, non-canonical or out-of-file range, absent target or invalid byte payload ends loading and offers manual retry. Show no old or unconfirmed evidence. Keep scope and selection.
- A retry issues one identical request and restores exact bytes and the expected destination. Honor moved focus and discard obsolete results. Preserve normal negative pages, shifted splits, context, large offsets, local jumps and the 200 ms progress interval.
- Windows fault injection must demonstrate baseline failures and recovery on the corrected executable using real host pages.

## Test Cases

Off-by-one boundaries, page before or after the target, malformed and null results, invalid bytes and size limits, offsets beyond safe Number precision, explicit retry and a superseding sample.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs220-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs220-recovery-1
git diff --check
```

On Windows, intercept selected successful source_at_byte replies in an isolated WebView, record the original page and inject a missing or mismatched result. Check the error, focus, request count, exact hex and recovered marker. Check a valid control and fixture digest and release. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

A focused test initially reproduced a null reply leaving the pane busy. All listed commands passed on the candidate, including 493 frontend tests, 103 portable checks, a locked release build, 187 Windows navigation observations unchanged from FS-219 and eight recovery checks. The new tests exercise 18 malformed replies followed by a valid 8,195-byte UTF-8-aligned page ending at the u64 limit, plus a late mismatched reply to a superseded header jump.

Eleven isolated Windows runs used a 24,897-byte Spring fixture at widths 660, 691 or 960 px and height 520 px. Locate byte 5403 locally, then request 9000. The host consistently returned page 1, start 8192, length 8192, target 0x44. Changing the returned start and page to zero or clearing just byte 808 in that page left the old application blank. A null result or null evidence left it waiting after settlement. A null page was accepted. These mutations were introduced in the test bridge after the real host replied.

Across the same five injections the candidate kept the pattern, removed stale evidence, cleared the busy state and focused the visible retry action. One Enter repeated only the original request, restoring focus, the complete expected hex page, highlight and exact byte 9000. The unchanged control needed just one request. All eleven inputs retained their digest and allowed exclusive locking after exit.

## Expected Files

Desktop API, source reader, frontend tests and this contract.

## Risks

Rejecting legitimate negative or shifted pages, coercing offsets to numbers, rendering an unavailable byte or changing focus after the user moved.

## Open Questions

None.

## Review Focus

Bounded work on untrusted lengths, exact arithmetic, failure isolation, no extra IPC and unchanged host semantics.

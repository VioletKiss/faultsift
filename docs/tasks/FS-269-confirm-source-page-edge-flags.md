# FS-269: Confirm source page edge flags

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent an inconsistent source response from hiding reachable context, enabling a nonexistent page or reporting an impossible line ending.

## Context

The adapter probes both sides of each adjusted byte boundary. The reader relies on six flags to explain physical lines in text and hex, identify individual CR and LF bytes and enable paging. A corrupt success can label a final standalone CR as part of a pair or disable navigation through the rest of a file. Silently rewriting the flags could hide a page mismatch. Verify the facts available on this page and reuse manual retry.

## In Scope

Validate page availability, physical continuation and split CRLF flags on relative and absolute reads. Exercise recovery and bring affected test data in line with actual file boundaries without weakening existing assertions.

## Out of Scope

Inferring unknown neighboring bytes, reading another page, recomputing nominal page geometry, changing Rust, IPC, visual layout or paging policy, new dependencies, release work and large logs.

## Dependencies

FS-121 physical lines, FS-175 split CRLF, FS-183 byte context, FS-221 source retry, verified FS-268.

## Technical Constraints

Use only the confirmed interval, exact file length and at most two local edge bytes. No scan, extra request or cross-page cache. Keep adjusted UTF-8 bounds, existing time and selection checks and 200 ms progress reporting.

## Acceptance Criteria

- Require six booleans. Previous and next agree exactly with the available bytes on either side. Neither file boundary continues a line. Only a page followed by more data and ending in a non-LF byte reports a trailing continuation.
- A split CRLF requires a continuing line on that side and a local leading LF or trailing CR respectively. Preserve plausible flags about unseen bytes, including standalone CR or LF at a continued cut. Keep interior byte explanations independent.
- Hide the inconsistent page and its actions and notices. Restore the exact original request on one deliberate retry. Recover focus, page contents, byte status and navigation. Preserve valid stale-response, sample-switch and local step behavior.

## Test Cases

Both read commands, incorrect flag types, BOF, EOF, adjusted edges, lone CR, split pair, LF, non-terminators, large offsets and one-byte pages. Exercise both sides of a real CRLF and check control availability.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs269-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs269-recovery-1
git diff --check
```

Compare isolated Windows builds with single-response fault injection on small Logback files. Check hints, byte status, controls, retry arguments, focus and request counts. Compare edge decisions to independent file-based expectations. Check hashes, exclusive access, independent review and exact-commit CI.

## Local Evidence

All listed commands passed on Windows. Both new command cases failed on FS-268. The candidate passed nine focused cases, 655 frontend tests and 125 portable driver tests. Updated synthetic pages and test file lengths to agree with their actual starts, ends and final bytes. Kept the existing assertions.

An independent check enumerated all 4,647 nonempty slices of 363 files of length one through five over ASCII a, CR and LF. Added 360 cases near large offsets, through u64::MAX, with lengths 1, 2 and 8,191–8,195. Derive flags from physical records and CRLF pairs in the complete inputs. Group by file length, page start and visible bytes, allowing any flag set observed in that group. For each command, try all 64 combinations and eight missing or non-boolean variants per field. Of 1,121,568 checks the candidate accepted all 10,014 original and 13,128 externally plausible cases. It rejected 617,754 impossible and 480,672 mistyped combinations that FS-268 accepted.

Nine WebView2 comparisons used 8,195-byte Logback files at 660, 691 and 960 pixels wide by 520. End with CR LF Z CR starting at 8191, or LF Y Z CR for the single-LF case. Flip one flag on the first matching fulfilled response. At page zero, change previous, next, leading continuation, leading split or continuation after LF. At byte 8194, change previous, next, trailing continuation or trailing split. FS-268 showed incorrect navigation or line information, including a fictitious second byte after the final CR. The candidate withheld all nine replies. One deliberate retry issued the identical query, restored focus and the correct evidence and controls. Local checks at 8191 or 8192 verified each half of a split CRLF or the standalone LF without another call.

All 207 navigation records matched FS-268. Eight recovery checks passed. Verified executable and input hashes and exclusive locks for all 18 focused and 16 navigation inputs. No large-file measurements.

## Expected Files

Desktop API, App tests and this task.

## Risks

Confusing line endings with file boundaries, treating any continuation as evidence of CRLF, rejecting valid partial lines and stale mocks that contradict the byte interval.

## Open Questions

None.

## Review Focus

Only locally provable contradictions, exact integer comparisons, reply ownership, no additional I/O and realistic test fixtures.

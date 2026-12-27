# FS-240: Retain evidence on sample reselection

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the investigator's place when activating the already selected global sample again.

## Context

The selector currently drops the byte marker, including a confirmed text range, even on the first page. On other pages it reads page zero and can supersede a pending jump. The reader already provides 回到样本 for a deliberate return. Simply disabling or ignoring every active selector would remove a recovery path when an off-page read fails and the pager is unavailable.

## In Scope

Separate a repeat selection from a real switch. Preserve the existing way to leave a failed relative or absolute query for the sample start. Document the distinction and exercise keyboard, pointer and asynchronous behavior.

## Out of Scope

New actions or shortcuts, per-sample history, caching pages, changing pager or retry policy, new requests, host, progress, dependencies, large files or release work.

## Dependencies

FS-051 sample switching, FS-056 pager, FS-075 explicit retry, FS-082 Enter repeat, FS-109 byte selection, FS-117 focus ownership, FS-118 local sample return and verified FS-239.

## Technical Constraints

Use the existing request identity, current sample and read state. Do not change the request to preserve a page, copy the evidence, register listeners or move focus on an ordinary repeat. Preserve the 200 ms open interval.

## Acceptance Criteria

- Reactivating the current sample on a ready page keeps the same evidence, marker, confirmed range, draft, mode, scope, page and reader scroll. No reads, including on preceding context, later pages or absolute requests. Leave the selector keyboard accessible.
- A repeat while reading must not supersede, reset or duplicate the request. Keep a pending jump's target without reclaiming focus from the selector. A held Enter must not initiate recovery when a failure arrives.
- When a nonzero relative or absolute request has failed, allow a deliberate activation of the selected sample to request its page zero once. Preserve the original manual retry option until that action. Repeating on a failed relative page zero must not silently retry or discard an exact retry destination.
- A different sample still starts on its own first page, retiring the previous marker, draft and outstanding request. Preserve single-occurrence availability and the deliberate 回到样本 action.

## Test Cases

First and last, text and hex, confirmed range, edited draft, local and cross-page reads, before and after the sample start, pending and failed reads, retry and real switch, keyboard and pointer.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs240-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs240-recovery-1
git diff --check
```

Compare Windows builds with the 47,337-byte FS-238 Spring fixture in compact and split windows. Check source element identity, nonzero scroll, bytes, marker, sample, mode, exact requests and focus. Hold real replies then deliver or fail them to exercise recovery and supersession. Verify hashes, exclusive locks after exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Four focused cases failed on FS-239. All five now pass, including an exact class jump retry on relative page zero. All commands above passed with 536 frontend tests, 113 portable checks, 199 unchanged Windows observations and eight recovery checks. All seven navigation input hashes matched and all 14 copies could be locked exclusively after exit.

Compared FS-239 (5cd49b51) with FS-240 (13b27544) on Windows in seven paired runs at 660, 691 and 960 pixels wide. On the first and last samples, a later page and preceding context, the old reader dropped the marker or fetched page zero. The candidate kept the same element, page bytes, hex marker, edited draft and 67 px scroll with no new read, including a confirmed [0, 8192) range. Explicit return still cleared the marker and returned to the start. Held replies for byte 10001 confirmed that a repeat preserved the destination and selector focus, a held Enter after failure left recovery to a fresh press and a late failure could not replace the newly selected last sample. All 14 fixture hashes and post-exit exclusive locks passed.

## Expected Files

Desktop investigation, interaction tests, keyboard guide and this task.

## Risks

Losing a recovery path on single-occurrence groups, changing a legitimate switch, letting held input activate a newly available recovery or dropping a pending target.

## Open Questions

None.

## Review Focus

Distinguish a page-zero number from an absolute offset string, keep held Enter and stale focus guards, preserve deliberate jumps and check exact reads.

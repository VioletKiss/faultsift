# FS-120: Explain how a selected byte range overlaps the sample

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Tell investigators when the text they selected includes bytes outside the representative event.

## Context

The original reader describes the sample and page intervals. After a selection, the current byte label can switch between 样本内 and 样本外 when the user inspects the endpoints of a single unchanged range. Counting selected characters or reusing the page totals gives incorrect results for partial selections, malformed sequences and multi-byte text. Intersect the confirmed file coordinates with the existing sample interval.

## In Scope

Explain the membership of a confirmed text selection beside its range in the byte readout. Test mixed and single-region selections, both endpoint actions and clearing.

## Out of Scope

Extra controls or navigation, automatic selection listeners, changes to selection mapping, native copy, sample identity or pagination, full-document analysis, file or command changes, dependencies and large-file tests.

## Dependencies

FS-059 sample coordinates, FS-101 selection mapping, FS-109 range retention, FS-112 byte units, FS-118 return and FS-119 smoke.

## Technical Constraints

Use only the two confirmed half-open intervals with exact integer arithmetic and constant work. No new storage, byte walks, selection tracking or IPC. Keep text, hex, highlights, input and current-byte membership unchanged. Preserve the 200 ms polling policy.

## Acceptance Criteria

- Distinguish a selection wholly before, within or after the sample. For a mixed selection show the exact counts of original bytes in each nonempty part, in file order, clearly attributed to the selection. No zero-length parts, rounding or inclusion of a byte at the exclusive end.
- Keep range membership stable as the active byte crosses a boundary, including endpoint jumps, ordinary steps within the selection and changed drafts. Continue showing the current byte's own membership and value. Use the actual selected sample across evidence changes.
- Show feedback only for a confirmed range and clear it on range exit, marker removal, return, mode, sample or page change. Neither a direct byte jump nor re-entering a retired range recreates it.
- Retain exact bytes and current scope, keyboard and pointer behavior and visible marker and readout on compact and wider windows. Do not request another page to explain membership.

## Test Cases

Partial selections crossing a sample end, the entire sample, context-only ranges touching either boundary, backward selection, one byte, CRLF, non-ASCII and damaged UTF-8, adjacent and endpoint jumps, downstream messages, high offsets beyond 2^53 and stale evidence.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs120-nav-1
git diff --check
```

Compare the old and new packaged reader on Windows WebView2 using a small synthetic file. Include a selection crossing a real sample boundary and check counts against original bytes. Check both endpoints, focus, visible readout and no additional requests. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands above passed, including 183 frontend tests, 37 driver tests and 102 Windows navigation checks. Four targeted tests exposed the missing readout before implementation. An additional local byte-count oracle agreed on 270,000 pairs of nonempty intervals in 24-byte windows near zero, 2^53 and the unsigned 64-bit limit, including 127,650 mixed ranges.

WebView2 at 660×520 and 1280×768 exercised nine selections and 91 states per size on a 38,543-byte synthetic file. FS-119 lacked the membership label. With the change, selecting [37797, 37822) backwards across the end of sample [207, 37807) showed 10 sample and 15 following bytes. Button cases showed 1 and 1, then 10 and 102 including Chinese text. Focus, visible readout and marker, range retirement and bytes passed. Only the six explicit page changes per size requested source data.

## Expected Files

Desktop byte readout, tests, styles if needed and this task.

## Risks

Confusing an active byte with the entire selection, classifying a touching interval as mixed, losing precision at high offsets, stale state or obscured text on a compact display.

## Open Questions

None.

## Review Focus

Half-open arithmetic, exact original bytes, labels and lifetime, independent evidence and compact layout.

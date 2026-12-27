# FS-234: Confirm pattern activity destinations before offering navigation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Protect a reader from a wrong-direction step, an unusable activity summary or a broken return to the global list. Keep the active evidence usable during a local retry.

## Context

The two activity reads share the same minute coordinates and retry behavior. A fulfilled null can leave a permanent wait, a malformed coordinate can reach the date formatter and contradictory targets can silently offer a misleading action. Checking at render time would leave the controls and retry logic to handle the errors separately. Looking up every candidate before display would introduce speculative reads. Check the bounded responses at the existing desktop API boundary instead.

## In Scope

Validate the pattern_activity and pattern_neighbors replies against their request, the current minute page for steps and their own fields. Use the existing per-region failure and recovery path. Add focused interaction tests.

## Out of Scope

Proving true adjacency or recomputing the aggregate, reconciling independent replies or cached rows, changes to source samples, commands, Rust, dependencies, large logs or release work.

## Dependencies

FS-048 and FS-049 activity, FS-050 steps, FS-093 recovery, FS-125 and FS-129 counts, FS-231 timeline confirmation and the verified FS-233 suite.

## Technical Constraints

At most three minute targets per reply. Use exact decimal u64 counts, the existing sparse group order and occupied timeline page limits. No scan, additional request, timer or cache. Preserve the 200 ms progress interval, session invalidation and obsolete-read guards.

## Acceptance Criteria

- Accept all-untimed, single-minute, sparse and pre-epoch results, valid ties and exact large counts. Require whole renderable minutes, bounded integer pages, feasible activity cardinality, ordered endpoints, a consistent earliest peak and matching coordinates and counts where anchors overlap.
- Each available step must be strictly on the indicated side of its requested minute with a compatible timeline page. Allow both endpoints to be absent and sparse jumps across multiple pages. Allow a scoped pattern page earlier than its global page. Require the correct global return page.
- An unusable fulfilled reply must expose only a safe local retry for that region. Keep the selection, other region and source intact. No destination reads until the user chooses a valid action. Explicit retry repeats only the failed request and respects focus and subsequent selection changes.

## Test Cases

Missing fields, null, invalid time, impossible page or count, invalid peak ties, disagreeing endpoints, reversed or repeated steps, malformed return page, delayed replies, manual retry, genuine host errors and valid controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs234-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs234-recovery-1
git diff --check
```

Compare Windows builds in isolated WebView2 runs on a small synthetic log. Alter real fulfilled activity replies and check controls, retained evidence, focus and exact read counts. Verify fixture integrity after exit, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Both null-reply tests failed before the change. All listed commands passed on the candidate, including 521 frontend and 109 portable navigation tests. Windows release SHA-256 `fd28ccd4b7afdf02328b39f28180ed76e1773c369903c475212fa02514084d39` matched the 196 FS-233 navigation observations and seven input hashes. Four recovery profiles passed eight checks.

Use a 5,850-byte Spring log with 48 occupied minutes. The first pattern occurs once at 00:00, twice at 00:03 and once at 00:47. At 660×520, 691×520 and 960×700, open the pattern from 00:03. After the real host succeeds, alter the earliest peak tie, peak time, last target, activity response (null), active total or untimed count. Separately change the next direction, return page, scoped page, neighbor response (null), time or count.

FS-233 offered no retry for any of the 12 faults. Three lost the investigation view, two left the reader waiting and seven exposed inconsistent information or actions. On the candidate all 12 and two further sequences of six faults offered retry, preserving the same highlighted source, selection and unaffected region. Each activation repeated only the failed read. Successful retries focused the recovered region. Choosing the last or next minute then reached 00:47 with one timeline page, one pattern page and one neighbor query. Both controls made the same three requests. Changing patterns retired late null replies in both regions. All 34 comparison inputs retained their hashes and permitted exclusive locking.

An additional position check enumerated the possible row positions of three ordered minutes on pages 0, 0–4 and 0–4, with each gap drawn from 1, 2, 5, 15, 16, 17, 25, 31, 32, 60 and 95 minutes. Across 7,257 comparisons, including the maximum occupied span and one beyond it, all 2,649 valid and 4,608 invalid cases matched the API checks. This verifies internal feasibility only. Actual membership and nearest neighbors still come from the host. No large logs were run.

## Expected Files

Desktop API, investigation controls, focused tests and this specification.

## Risks

Mistaking a sparse group index for a scoped position, assuming adjacent occupied minutes, rounding counts or treating file order as chronological order.

## Open Questions

None.

## Review Focus

Valid sparse targets and ties, page math, decimal bounds, local recovery, late results and unchanged request cardinality.

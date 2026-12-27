# FS-238: Validate source highlight ranges

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the original source, its highlighted sample, byte membership and counts consistent when a source reply has invalid highlight coordinates.

## Context

FS-220 and FS-221 check the bytes, the page interval and the full sample bounds. The reader also slices this page using local indices. A plausible but wrong index can count context as sample. An annotation extending past the sample can duplicate bytes in the displayed evidence. The host normally returns exact clipped coordinates. Reject an inconsistent reply at the existing boundary instead of guessing at corrections or reading the file again.

## In Scope

Check the local sample endpoints and the structure, order and containment of its optional first-sample header and exception spans on both read paths. Reuse the current retry and obsolete-result handling. Add regression cases and correct only inconsistent mock coordinates needed to match the existing adapter.

## Out of Scope

Rust, IPC, re-parsing log text, inferring page numbers, time metadata, notice bitmaps, validating semantic labels against the file, unrelated controls, dependencies, performance benchmarks and release work.

## Dependencies

Verified FS-237, FS-054 class annotations, FS-059 sample and page bounds, FS-075 retry and FS-220/221 source validation.

## Technical Constraints

Match the adapter's half-open intersection with the actual returned page using exact whole-file offsets. Keep work constant per reply beyond the existing byte validation. No page copy, extra request, scan, cache or validation during rendering and scrolling. Preserve the 200 ms progress interval.

## Acceptance Criteria

- Each selection endpoint must match its full sample coordinate clipped into the returned byte interval, including context-only pages before and after the sample and integers above the safe Number range.
- Only first samples can have representative spans. Each present span must use integer indices, be nonempty, ordered, disjoint and within the local highlight. Allow adjacent spans, clipped classes and a cause alone. Reject malformed or repeated class kinds.
- For a bad relative or absolute reply, hide unconfirmed evidence, exit loading and offer the existing safe manual retry. Preserve session, group, scope, sample and display mode. A retry must use the identical query and recover exact bytes, highlight, target and normal focus. Ignore superseded replies.
- Preserve valid evidence, annotation rendering, next and previous navigation, byte markers, adjusted UTF-8 splits and compact Windows operation.

## Test Cases

Incorrect but in-bounds endpoints, reversed, missing and noninteger fields, shifted or overlapping spans, context pages, mixed pages, exact EOF, first and last samples, rejection, manual retry and delayed reads.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs238-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs238-recovery-1
git diff --check
```

Compare Windows builds using bounded Spring fixtures at 660, 691 and 960 pixels wide. Alter highlight coordinates only on fulfilled host replies for initial or switched samples, paging and absolute jumps. Verify the original defect, explicit retry, request arguments, rendered bytes and selection. Check hashes and exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 531 frontend tests, 113 portable driver tests, 199 Windows navigation checks and eight recovery checks. All navigation observations and seven fixture hashes matched FS-237. The three focused tests exposed wrong results on the baseline. Seven older mock setups needed corrected sample or selection coordinates or explicit null spans to match the host. Existing assertions were retained.

For each of the ten-byte windows beginning at 0, 2^53 − 3 and u64::MAX − 10, paired every nonempty subinterval as the page with every nonempty subinterval as the sample. Counted page positions before each sample boundary independently. Relative First and absolute Last accepted 18,150 consistent replies and rejected all 36,300 single-endpoint perturbations, one invocation each.

Seven Windows comparisons used a 47,337-byte Spring file with two 22,323-byte occurrences of the first exception pattern. Modified only the first matching fulfilled response at widths 660, 691 and 960 px and height 520 px. FS-237 accepted incorrect starts and ends, a message span on Last, an overlapping message, an unknown class kind and a cause running three bytes into context. The latter repeated bytes in the reader. Extending the highlight by one at offset 22,323 incorrectly labeled the first byte of context as sample. All seven faulty replies now hide the evidence until one explicit retry of the same query. Checked exact page bytes and marks, reader focus, sample, mode and counts. The recovered absolute target correctly showed context with 5,939 sample and 2,253 context bytes. Verified both binaries and all 14 input hashes and exclusive locks.

### CI follow-up

[The first frontend job](https://github.com/VioletKiss/faultsift/actions/runs/52147610543/job/161250828421) failed in the existing missing-minute recovery test. On focus of the timeline retry button only the whole-file pattern request had started. Local observation of the same transition showed buckets `[null]` on focus and `[null, 0]` once the scoped row appeared. Wait for the scoped count on that row before asserting focus and both exact request histories. This test-only correction keeps the original retry assertions.

Repeat the listed checks with fresh output directories `target/fs238-nav-2` and `target/fs238-recovery-2`. Also run the focused test and acceptance replay.

```text
pnpm --filter @faultsift/desktop test src/App.test.tsx -t 'retries a missing located minute on the loaded page'
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
```

Both commands and the full local sequence passed after the change, including ten replay tests. The rebuilt Windows executable passed the seven fault cases again with the same input hashes, retry requests and recovered evidence.

## Expected Files

Desktop API checks, interaction tests and this task.

## Risks

Rejecting legitimate context or clipped annotations, losing integer precision, recomputing nominal page boundaries or hiding faulty evidence by normalizing its ranges.

## Open Questions

None.

## Review Focus

Agreement with document.rs, bounded field checks, unchanged rejection and retry semantics, mock fidelity and no extra reads.

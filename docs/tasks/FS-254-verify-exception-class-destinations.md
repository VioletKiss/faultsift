# FS-254: Verify exception class destinations on pattern pages

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Protect first-sample class actions from malformed page and origin metadata, including long Java exception chains spanning multiple source pages.

## Context

FS-253 checks header previews. On FS-253 an altered string end page in the primary class of a real three-page exception instead requested a byte lookup in its cause. A malformed class origin could appear as an object label.

## In Scope

Validate primary and deepest cause previews, first and last page coordinates and any absolute origins as part of pattern page acceptance. Keep local retries and class navigation.

## Out of Scope

Parsing class names in React, verifying source responses, inferring missing labels, scanning any log bytes, new IPC, dependencies, large logs or releases.

## Dependencies

FS-053 class information, FS-054 original links, FS-108 last included byte, FS-152 absolute origins, FS-230 pattern recovery and verified FS-253.

## Technical Constraints

Use the existing 192-byte ASCII class limit and nominal 8 KiB page grid relative to one global first sample. Check at most two classes per row on at most 20 rows. Use exact integer arithmetic for byte bounds. Retain no extra pages or file history. Preserve 200 ms opening progress.

## Acceptance Criteria

- Keep absent and partial chains, including partial with no known classes or with a cause only. Require a boolean partial flag and a primary for complete chains. Accept ASCII class bytes including dots, digits, dollar and underscore. Reject malformed or oversized names and unknown field shapes for the two roles.
- Require nonnegative safe integer pages that fit the file. A complete token has no end page unless split across two adjacent pages. A truncated preview carries 192 ASCII class bytes and an ellipsis, a canonical u64 origin and an end page no earlier than its first. Include same-page zero. Do not derive missing destinations from an ellipsis.
- Reject impossible class order, overlaps, conflicts with known header ranges and pages or origins that cannot share a first-sample start within the file. Do not divide an absolute origin by the page size to infer its relative page.
- Withhold unusable pattern pages and dependent reads. Retrying the same page deliberately restores the intended controls. Preserve existing keyboard, scope, sample, evidence, stale-result and retry behavior.

## Test Cases

Direct, partial and absent chains, malformed origins or roles, wrong page types, out-of-file and reversed pages, split names, cross-role conflicts, nonzero anchor, exact large values, local retry and genuine edge navigation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs254-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs254-recovery-1
git diff --check
```

Compare Windows builds on a Logback exception with both classes crossing page boundaries. Alter one class property per experiment, inspect calls and labels, then check a deliberate retry and the exact class edge. Check hashes, exclusive locks, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The original implementation displayed an invalid partial flag on an otherwise valid row. All 29 focused class and evidence tests passed after the change. Five old truncated fixtures now carry the actual first and last page metadata and origins. The listed checks passed with 610 frontend tests, 118 portable checks, 203 Windows observations identical to FS-253 and eight recovery checks. Seven navigation hashes and 14 exclusive locks matched.

Seven Windows pairs compared FS-253 (ece2254b) and FS-254 (87bbd854) at widths 660, 691 and 960 by height 520. Use a 22,117-byte Logback sample with primary bytes [63, 10008) and cause bytes [10055, 22080). Inject a string primary end page or cause start page, a negative cause end page, an object primary origin, an overflowing or misplaced cause origin or a cause name with a direction control.

FS-253 issued two byte requests for class pages, sent a negative page and displayed four malformed labels. FS-254 withheld each bad page until an explicit retry. All seven recovered actions showed the expected class bytes, including final X and Y on page indices one and two. No action requested a byte lookup. All 14 input hashes and exclusive locks passed.

An independent local calculation enumerated possible sample starts through the header offset (zero to 32) for 20,000 generated combinations of long, short and split classes on 8 KiB pages. With five more cases near u64 maximum, 1,415 were accepted and 18,590 rejected. All matched the reader.

## Expected Files

Desktop API, App interaction tests and this task.

## Risks

Mixing absolute and relative offsets, treating strings as byte lookups, rejecting partial evidence or mistaking a split name for truncation.

## Open Questions

None.

## Review Focus

Class bounds, feasible shared sample coordinates, optional markers, first-sample semantics, no new reads and safe pattern retry.

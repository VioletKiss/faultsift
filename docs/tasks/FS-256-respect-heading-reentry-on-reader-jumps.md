# FS-256: Respect heading re-entry on minute jumps from the reader

- Status: Implemented
- Owner: Codex
- Related ADRs: 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the user's new focus when a minute selected from the reader finishes loading after they left and returned to the timeline heading.

## Context

On FS-255 in a 660 by 520 window, pressing Tab and clicking the heading again while a reader jump was pending still focused the minute and scrolled the window by 77 pixels. The pager and the frequency action already distinguish uninterrupted focus from re-entry. The reader uses a separate reveal on the selected minute.

## In Scope

Retire the original focus handoff when the heading loses focus during a jump from a pattern activity or sample minute. Include re-entry on retry. Keep the data selection and alignment within the list independent of moving focus.

## Out of Scope

New shortcuts, changing visibility thresholds, neighbor steps, changing how failures are displayed, host requests, data contracts, large-log experiments, dependencies or release work.

## Dependencies

FS-127 reader jumps, FS-180 minute focus, FS-235 peak focus, FS-247 heading re-entry, FS-249 leader focus and verified FS-255.

## Technical Constraints

Use the existing heading and jump lifetime. Avoid timers, new listeners, extra renders, IPC, retained rows and page copies. Keep 200 ms open progress.

## Acceptance Criteria

- After leaving and returning to the heading during a delayed reader jump or its retry, keep the newly focused heading and avoid a window reveal. Select and align the correct minute inside the list, retaining its tab stop, scoped pattern, sample and evidence.
- Preserve uninterrupted transfers, deliberate same-page jumps and another jump to the same pending minute. Keep explicit retry available and respect it as a fresh action. No duplicate timeline requests or extra source reads.
- Preserve failure behavior, scrolling away, unrelated focus, superseding jumps and the adjacent-minute, peak and pager controls.

## Test Cases

Latest, earliest and peak activity, sample minute, delayed cross-page success, retry and renewed jump to the same target. Include both focus paths, retained hex evidence and unchanged query counts.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs256-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs256-recovery-1
git diff --check
```

Compare Windows builds on a three-page timeline. Hold a real reply, leave the heading with Tab, click back onto it and release the reply. Check window scroll, active element, internal alignment, selected minute, evidence and requests. Include ordinary and retried jumps with and without departure. Verify fixture hashes and exclusive locks, independent review and exact-commit CI.

## Local Evidence

Four of seven focused cases failed on FS-255 when the minute took focus after re-entry. All seven passed on FS-256. The listed checks passed with 621 frontend tests, 118 portable checks, 203 Windows navigation observations identical to FS-255 and eight recovery checks. Seven paired hashes and 14 exclusive locks matched.

Six Windows pairs compared FS-255 (7dcdb488) and FS-256 (6742e1bc) with the 6,784-byte Spring fixture from FS-235. Use widths 660, 691 and 960 at height 520, keyboard and pointer reader actions, and the last sample of orders.Dispatch in hex. Hold each real timeline page until the scoped patterns arrive. Leave with Tab and click the heading before releasing the sample, earliest, retried peak and latest jumps. For retry, reject the initial delivery and activate Retry with Enter.

FS-255 moved focus on all 24 re-entries and scrolled the document by 77, 207 or 181 pixels respectively. FS-256 kept heading focus and window scroll on all 24, aligning the selected minute within its list. All 18 uninterrupted, retried or renewed transfers and 42 later same-page actions still reached the minute. Requests matched across builds, with nine timeline queries per sequence including two retries and no additional source or activity queries. The same hex sample stayed mounted. All 12 comparison hashes and exclusive locks passed.

## Expected Files

Desktop Investigation, App tests and this task.

## Risks

Suppressing the actual selection or a fresh focus transfer, refocusing on delayed success or carrying old intent across positions.

## Open Questions

None.

## Review Focus

Focus lifetime on repeat and retry, internal alignment, actual keyboard and pointer delivery and unchanged evidence.

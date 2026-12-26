# FS-149: Restore the confirmed offset on repeated byte jumps

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

A direct byte jump should show the requested address without an unrelated draft or an old validation error, including when the byte is already marked.

## Context

FS-094 explicitly resets the draft for repeated sample-edge jumps. The page direction action and the newer preview actions can return early when the address matches. The form then keeps a different or invalid value even though the reader has focused the requested byte. FS-114's separate shortcut to resume reading deliberately preserves drafts.

## In Scope

Make repeated direct byte destinations consistent in the original reader. Preserve deliberate drafts during focus-only navigation. Verify the difference in tests and on Windows.

## Out of Scope

Changing manual validation, byte arithmetic, selection rules, typed offsets during unrelated renders, paging, file access, IPC, dependencies, releases or large log runs.

## Dependencies

FS-066 byte jumps, FS-080 stepping, FS-091 direction notices, FS-094 sample edges, FS-109 range markers, FS-114 reader re-entry, FS-142 and FS-147 preview jumps and verified FS-148 smoke.

## Technical Constraints

Keep the storage for drafts local to the form. Use the confirmed decimal address, independent of the edited draft. Reuse the loaded page and existing marker reveal path. Do not fetch data on a repeat, force a mode change away from hex, remount the reader, poll for layout or copy the page for a form edit.

## Acceptance Criteria

- Activating the same logger or message invalid-byte or direction action again, or explicitly locating the page's first direction control, restores the precise destination, clears any stale input error and focuses the visible byte. Cover both valid unsubmitted edits and rejected drafts.
- Retain marker membership, selection range if applicable, active sample, pattern and minute. Preserve exact large offsets and adjacent steps. No additional queries on repeats.
- Resuming reading via the reader shortcut still preserves the draft and error. Manual validation, sample edges, selection navigation, retry and late-reply handling continue to work.

## Test Cases

Repeated keyboard and pointer actions, fields with both diagnostics, page notice, typed changes and leading zeroes, range on the same page, an address beyond Number.MAX_SAFE_INTEGER, compact and two-column layouts.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs149-nav-2
git diff --check
```

Compare the previous Windows build with the new one on a small synthetic fixture. Check input, error state, exact marker and status, visibility, focus, selected scope and calls. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed with 266 frontend tests, 52 portable navigation tests and 133 Windows navigation checks on release executable `dda59c18bc2b81f7521debb2fe7cd178a014532c451a9d70c5688d1d1f130cd6`. Four focused regressions failed against FS-148, including a large offset. An interim form remount broke the existing sticky-banner reveal test. Keeping the same status node and tying the edit to its confirmed marker restored the original test and the new regressions.

On the 8,315-byte Logback direction fixture, repeat each of the four preview actions and the page direction action at 660 and 691 by 520, with draft `42` and rejected `00`. The FS-148 executable retained the stale input on all 20 pointer and 20 Enter repeats. The final build restored the exact offset and cleared the error with the byte visible on all 40. Reader re-entry retained the edit as designed. Both builds made the same five source reads per run, zero on repeats. Local comparison records are under `target/fs149/{old3,keysOld,new2,keys1}`.

## Expected Files

Desktop source reader, byte form and focused tests, plus this task.

## Risks

Clearing a draft on a focus-only shortcut, evaluating layout before an error disappears, using the draft as the destination, hiding the marker or performing another source read.

## Open Questions

None.

## Review Focus

Explicit jumps versus focus-only re-entry, form lifetime, unchanged evidence and read identity.

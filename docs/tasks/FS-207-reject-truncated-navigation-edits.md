# FS-207: Reject navigation edits before native truncation

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent an invalid insertion from becoming a valid page, segment or other navigation destination after the native text control shortens it.

## Context

FS-068 protects against line break cleanup. Each numeric field also allows an extra code unit beyond its longest valid value so overly long decimal strings fail validation. WebView2 drops a supplementary character if just one code unit fits. In a single-digit segment range, inserting a 2 followed by a rocket into the two-unit field can therefore leave just 2 for submission.

## In Scope

Check the proposed length of cancellable text insertions and pastes in the existing navigation field guard. Reuse each field's current rejection, error, reset and request retirement behavior.

## Out of Scope

Changing navigation grammar, destination limits, field sizes, IME composition handling, clipboard permissions, host commands, progress cadence, release work or performance measurements.

## Dependencies

Verified FS-206, FS-066 exact destinations, FS-068 local validation and FS-205 selection preservation.

## Technical Constraints

Use the live field limit and UTF-16 selection offsets. Discount the range being replaced. Do not allocate a combined string, retain incoming text, query the system clipboard or add global listeners. Keep valid native input and existing CR and LF rejection intact.

## Acceptance Criteria

- Prevent a cancellable paste or ordinary text insertion that would exceed the current field limit before it can silently truncate. Clear the draft, show the accessible validation message and prevent navigation to either the old draft or a valid prefix on Enter.
- Preserve ordinary edits that fit, including exact capacity and full or partial replacement. Do not interrupt interim non-cancellable composition, deletion or shortcuts.
- Keep the existing minute request retirement, Escape reset and subsequent valid navigation. No extra calls, evidence changes or selection changes for invalid submissions.

## Test Cases

Supplementary scalar just beyond the available space, long decimal input, partial and full selections, caret insertions, exact limit, multiline edits, pending minute reply, accessible feedback, retry and retained evidence. Cover page, segment, minute and byte fields.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs207-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs207-recovery-1
git diff --check
```

Compare a verified baseline and candidate using an isolated Windows WebView2 and a small real log. Exercise keyboard insertion, simulated paste and subsequent Enter and Escape. Verify requested pages, evidence and recovery, then compare native navigation records, input hashes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Four of six focused tests failed against FS-206. All listed checks passed on the candidate, including 459 frontend tests, 97 portable navigation tests, the release build, all 180 unchanged Windows navigation observations and eight recovery checks across four profiles.

In separate 660 × 520 WebViews, open a 24,897-byte synthetic log with 23 minutes and 23 patterns. Locate byte 5403 and replace a two-unit page or segment field with 2 followed by U+1F680 via native text insertion. The baseline retained only 2. Enter issued a real page 1 request (zero-based) for the timeline, patterns and sample segment in their respective runs.

The candidate recorded 56 observations across five fields. Overlong native insertions, simulated paste events and edits exceeding the space released by a partial selection all cleared the draft and showed the linked error. Enter issued no read, preserved the source marker and kept focus. Escape restored the current value. Exact-limit edits and fitting partial replacements remained possible. Enter on a valid 2 then issued one source read for [8192, 16384). All four comparison inputs retained their hashes and allowed exclusive byte locking after exit.

## Expected Files

Desktop navigation input guard, frontend regression tests and this contract.

## Risks

Counting scalars instead of code units, ignoring selected text, clearing a valid replacement, allowing a stale lookup to navigate or changing ordinary focus and composition behavior.

## Open Questions

None.

## Review Focus

Native truncation evidence, current selection arithmetic, local rejection before submission and preservation of existing behavior.

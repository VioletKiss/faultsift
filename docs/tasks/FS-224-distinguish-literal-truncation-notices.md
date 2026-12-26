# FS-224: Separate quoted truncation notices from actual preview limits

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent a log message from sounding like a real truncation notice in a pattern button's accessible name.

## Context

The first 326 bytes of a Logback fixture suffice to produce two different groups with one accessible name. A 93-byte ASCII prefix followed by a four-byte emoji exceeds the 96-byte Logger preview. The first row ends its Logger preview with an ellipsis and announces a real origin at byte 37. A second row instead has a literal ellipsis in a complete 96-byte Logger and quotes the same origin notice in the message. On FS-223 the names coincide at equal counts, globally and in the selected minute.

## In Scope

Identify literal occurrences of the existing full Logger, message and exception-class truncation labels in each original preview. Reuse the screen-reader suffix after the count. Preserve the visible previews and genuine origins.

## Out of Scope

Changing the parser, grouping, limits, ellipsis policy, coordinate source, other notices, visible layout, controls or IPC. No guarantee of unique speech for arbitrary logs. No large-file or release work.

## Dependencies

Verified FS-223, FS-139 and FS-152 first sample origins, FS-187 field boundary, FS-199 byte warnings and FS-218 exception labels.

## Technical Constraints

Only inspect the bounded Logger and message already provided to the displayed row. Share literal labels with generated notices. Count by field before formatting. Preserve the order of earlier suffixes. Use the complete labels to avoid flagging ordinary discussion of truncation. No cross-row comparisons, extra reads, focus targets or dependencies.

## Acceptance Criteria

- The two actual Logback rows have different accessible names globally and within their minute. Real truncation remains associated with the original start byte. Only the quoted notice gains a field-specific count after the row count.
- Support repeated literal labels in one or both fields and mixtures with other cues or genuine truncation. Avoid counting generated annotations. Preserve ordinary messages including a bare 已截断.
- Preserve row sizes, visible text, tab order, sample and field bytes, counts and command sequence.

## Test Cases

A scalar crossing the Logger limit, a literal ellipsis, matching origin text, quoted message and class labels, repeated occurrences, combined cues and ordinary controls.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs224-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs224-recovery-1
git diff --check
```

Compare names in the actual Windows accessibility tree at two compact widths in both scopes. Check layout, focus, exact source and command sequence. Require fixture integrity and release, independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All four focused tests first failed on FS-223. All listed commands passed, including 499 frontend tests, 107 portable checks, a locked release build, all 193 Windows navigation observations unchanged and eight recovery checks.

A 326-byte, two-line UTF-8 Logback file without a final newline produced one Windows accessibility name for two different groups on the old build, and two on the new build. The real origin retained byte 37. The other name gained a literal Logger notice count in the message preview. This held for the global and minute lists at 660 × 520.

An 872-byte expansion to eight rows included repeated quotes in both fields, message and class notices, a mixed exception cue, bare 已截断 and an ordinary control. At 660 × 520 and 691 × 520 each scope went from seven distinct names to eight. Across all three comparisons, bounds, tab indices, visible field text and 36 keyboard selections per build agreed, including selected samples, exact Logger and message text, focus, and the same command sequences. All six files retained their digests and allowed exclusive locking after exit. The comparison used accessibility names. Speech synthesis was outside the check.

## Expected Files

Desktop pattern presentation, frontend tests and this contract.

## Risks

Counting the generated hint, over-announcing an ordinary phrase, masking earlier cues or changing accessible names of unrelated rows.

## Open Questions

None.

## Review Focus

Field boundaries, bounded work, exact generated labels, no fabricated origin or change to raw evidence.

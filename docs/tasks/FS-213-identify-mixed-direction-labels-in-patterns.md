# FS-213: Identify mixed direction labels in accessible pattern names

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish literal Unicode direction labels from real direction controls in the same pattern preview when the accessible name flattens the styled spans.

## Context

On Windows FS-212, three distinct Logback messages yield the same accessible button name. A U+202E control followed by the six characters U+202E, the reverse order and two actual controls are all read as two identical labels. The same issue occurs when the two codes differ and in logger previews. The direction action already has the first actual control's original byte.

## In Scope

Extend the trusted suffix after occurrence counts on global and scoped pattern rows. For each affected preview note the presence of literal direction labels and report the first real direction control's code and exact file byte. Keep the visible fields and original actions.

## Out of Scope

New headings, visible badges, new actions, changing filenames, raw evidence, parser, normalization, grouping, preview limits, IPC, dependencies or release work. No universal uniqueness guarantee for Unicode or arbitrary log strings.

## Dependencies

Verified FS-212, FS-085 direction display, FS-185 adapter-supplied coordinates and the FS-187, FS-194 and FS-199 accessible origin cues.

## Technical Constraints

Use only bounded original logger and message previews on the current page. Recognize literal labels that match the uppercase U+ notation of actual Bidi_Control characters. Use existing first-control metadata and decimal offsets directly. No inferred byte positions, duplicated display text, new reads, focus targets, observers or layout measurements.

## Acceptance Criteria

- Name the field, literal direction notation, first real control code and byte in the accessible suffix when the field combines both kinds. Handle a literal for a different direction control and both fields independently.
- Preserve the original name for plain fields, real controls alone, literal notation alone and unrelated Unicode labels. Preserve previous origin cues, counts and exact large offsets.
- Verify the global and minute lists, original first-sample content and real byte targets in the packaged Windows reader. Preserve visible layout and command counts.

## Test Cases

Reversed real and literal labels, adjacent real controls, different direction codes, repeats, logger and message, mixed special-character and time cues, maximum u64-scale addresses, ordinary labels and short or truncated previews.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs213-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs213-recovery-1
git diff --check
```

Use a local synthetic Logback file to compare WebView2 accessibility trees, visual bounds, trusted keyboard navigation, raw fields and hex markers against FS-212. Check navigation records, recovery, fixture hashes and exclusive access. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The positive accessible-name regression failed on FS-212. All listed commands passed with 481 frontend tests, 98 portable tests, a locked production build, 183 Windows navigation observations identical to FS-212 and eight recovery checks. Tests include 18446744073709551601, distinct fields, existing notices and exclusion of longer labels such as U+202E0.

In a 642-byte Logback fixture at 660 × 520 and 691 × 520, each global and minute list had twelve patterns. The WebView2 accessibility tree exposed seven distinct button names on the previous build and twelve on the candidate. Two previously identical names now report the actual first U+202E at bytes 43 and 102. The adjacent-controls case retains its original name. This verifies the accessibility tree without measuring speech output.

Across the two candidate runs, 48 keyboard selections matched the raw samples and fields. All 44 direction actions reached the correct focused hex target with no extra requests. Compared with FS-212, visible fields, row dimensions, overflow, tab stops and the sequence of 59 calls after setup matched for each width. The four probe inputs retained their digests and passed exclusive locking after exit.

## Expected Files

Desktop investigation, focused frontend regression tests and this task.

## Risks

Mistaking a label for an actual byte, announcing a generated label as literal, rounding an address, noisy names for unrelated previews and changing visible layout or keyboard behavior.

## Open Questions

None.

## Review Focus

Field boundaries, actual adapter metadata, independent literal detection, address precision and accessible names in both scopes.

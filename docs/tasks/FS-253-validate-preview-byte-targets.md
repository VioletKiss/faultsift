# FS-253: Validate preview byte targets before offering evidence actions

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent an invalid Logger or message annotation from highlighting an unrelated byte, crashing the reader or displaying an unusable jump.

## Context

With one field altered in a real Logback pattern reply on FS-252, a Logger direction jump meant for byte 8176 instead highlighted byte 1 in the timestamp. A null direction code blanked the reader. FS-230 checks pattern pages before display but excludes preview annotations.

## In Scope

Check first-sample Logger and message ranges and any supplied invalid-byte, direction and special-character annotations in both pattern scopes. Use the current pattern retry for unconfirmed pages.

## Out of Scope

Reconstructing log bytes, inferring new offsets, proving the source from a lossy preview, requiring a range for unannotated text, class or source-page validation, changing host behavior, dependencies, large logs and release work.

## Dependencies

FS-069 and FS-104 header ranges, FS-140 through FS-142 invalid bytes, FS-147 and FS-185 control targets, FS-230 pattern page recovery and FS-251 checked file size. Continue from verified FS-252.

## Technical Constraints

Use only the current 20-row page and confirmed file size. Bound preview work by the 96-byte Logger and 192-byte message caps. Only inspect character positions for supplied markers. Keep decimal offsets exact. Do not derive an actual jump from a rendered string, assume a replacement always occupies three source bytes, or send extra IPC. Preserve 200 ms progress.

## Acceptance Criteria

- Accept explicit null ranges without annotations. Supplied ranges must have canonical unsigned decimal u64 endpoints, be nonempty, ordered Logger before message when both exist and fit the file. Check truncation against the original byte length. Bound preview text in UTF-16 units by the byte cap plus any appended ellipsis.
- Reject orphaned, out-of-range, malformed, conflicting or implausible offsets. Match provided direction and special codes to the first real character of each category. Their full width must fit the preview cap and field. A truncated annotated prefix must account for at least the cap minus three bytes. Allow literal replacement characters before damage and uncertain lengths of malformed sequences after it.
- Withhold the entire unusable pattern page and dependent actions. Keep timeline navigation and deliberate local retry. A valid retry restores the correct targets without rereading unrelated panels. Preserve empty fields, large offsets, literal ellipses, malformed UTF-8 and first-sample navigation from Last.

## Test Cases

Both fields and scopes, bad ranges and truncation, wrong code points, leading byte and span bounds, adjacent and overlapping markers, damaged and literal text, large coordinates and valid recovery.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs253-nav-2
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs253-recovery-2
git diff --check
```

Compare Windows builds on the desktop direction fixture. Alter one returned field, inspect the resulting target or error, retry manually and verify the destination against the original bytes. Check command order, hashes and exclusive locks. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The initial pattern page regression failed on FS-252. Independent review found that an early candidate accepted a truncated Logger prefix of at most 92 source bytes. A new regression reproduced that failure and accepted 93 bytes on retry after the fix. All 47 focused preview tests passed. The listed commands passed with 608 frontend tests, 118 portable checks, 203 Windows observations identical to FS-252 and eight recovery checks. Seven navigation hashes and 14 exclusive locks passed.

Eight Windows pairs compared FS-252 (81c1435d) and FS-253 (ece2254b) using the 8,315-byte Logback direction fixture at widths 660, 691 and 960 by height 520. In each field move the special, direction or invalid target to byte zero, one or two respectively. Also test a null message direction code and a nondecimal message end.

FS-252 highlighted six bytes outside the indicated fields, blanked the window on the null code and threw on the end action. FS-253 offered a pattern retry in all eight cases before any source request. Retrying the same page once restored the real targets with no timeline read or rendering error. The six marker offsets matched the fixture bytes at 8174, 8176, 8175, 8193, 8191 and 8189. The end action requested byte 8195. All 16 probe fixture hashes and exclusive locks passed.

An additional local check exercised the compiled reader with Rust lossy UTF-8 previews ending at u64 maximum. Vary ASCII padding from zero through each cap plus three, order a supplementary character and literal replacement, damage of one to three bytes, direction and special controls around the cut. All 14,208 original combinations passed. All 13,584 variants moving a supplied annotation outside the field were rejected. The preview can establish plausible positions only. Source bytes remain authoritative.

## Expected Files

Desktop API, investigation pattern request, App interaction tests and this task.

## Risks

Confusing UTF-16 indices with source coordinates, mishandling replacement widths, rejecting literal ellipses or allowing an unconfirmed byte jump.

## Open Questions

None.

## Review Focus

Actual adapter bounds, optional marker combinations, lossy prefixes, exact integer handling and local retry.

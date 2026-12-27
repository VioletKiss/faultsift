# FS-255: Verify source text notices against the page bytes

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep original evidence readable and byte navigation trustworthy when encoding or direction notices in a source reply are damaged.

## Context

On FS-254 a null direction code point in a successful source page reply blanked the Windows application. Checking only field shapes would still let a misplaced bit move a selection or jump to an unrelated byte. The adapter already supplies the bytes needed to check both kinds of notice.

## In Scope

Check source_page and source_at_byte notices at the desktop API boundary. Route unusable evidence through the existing local retry. Keep displayed bytes and selections unchanged for valid replies.

## Out of Scope

Changing decoding or rendering, inferring new warnings for the user, changing Rust or IPC, new reads or permissions, file-wide analysis, releases or large-log measurements.

## Dependencies

FS-057 invalid UTF-8, FS-084 direction controls, FS-090 and FS-091 page bitmaps, FS-221 source recovery, verified FS-254.

## Technical Constraints

Check only the returned adjusted page (1 to 8,195 bytes) in linear time with constant auxiliary space. Retain no per-finding lists or shadow pages. Keep the 200 ms opening feedback interval.

## Acceptance Criteria

- Require exact page-relative starts of nonempty invalid UTF-8 chunks and the first valid direction control with its scalar. Require null for absent notices. Distinguish literal U+FFFD, malformed prefixes, valid supplementary characters and all twelve controls recognized by the adapter.
- Require a bitmap only for multiple occurrences of that kind. Check every unsigned 32-bit word, including bit 31, the first finding, word count, all remaining starts and unused tail bits. Reject missing, misplaced and extra findings without trusting incoming collection sizes.
- Never display an inconsistent page or use its offsets. Provide retry for the exact same page or absolute byte, without automatic reads. Recover focus, evidence, accurate local steps and byte targets after a good reply. Preserve previous selection and stale-response safeguards.

## Test Cases

Both commands, malformed shapes and absent fields, altered first indices and codes, invalid chunk boundaries, omitted or extra words and bits, word and page edges, sparse and dense pages, mixed notices, exact large offsets, manual retry and local steps.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs255-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs255-recovery-1
git diff --check
```

Compare Windows builds by altering one successful source response at a time using the desktop direction fixture. Check blank windows, incorrect or missing notices and local jumps, then deliberate retry, request counts and exact bytes. Compare valid and altered notices against independently derived expectations. Verify fixture hashes, exclusive locks, independent review and all required push checks at the exact SHA.

## Local Evidence

Both source commands previously displayed an invalid start shifted into a continuation byte. After the fix each recovered after 34 different bad replies. Seven older fixtures now include the notices the adapter emits. All listed checks passed, including 614 frontend tests, 118 portable checks, 203 Windows observations identical to FS-254 and eight recovery checks. Seven navigation hashes and 14 exclusive locks matched.

Eight Windows pairs compared FS-254 (87bbd854) and FS-255 (7dcdb488) at widths 660, 691 and 960 by height 520 on the same 8,315-byte Logback direction fixture. For page zero, inject a null control code, an object instead of an invalid bitmap, an extra control bit at 32, a first invalid offset of 1 or an absent invalid bitmap. For the byte at 8191, inject a nonnumeric direction index, a missing direction notice or a set tail bit past EOF and step forward twice.

Four old windows went blank, including one on the second step. Other cases showed a false warning, missing notices or steps, or a jump to ASCII t at 32. All eight new windows offered local retry. Each retried just the original request and focused the restored source. Page steps reached 8176 (E2) without another read and byte jumps restored 8191 (D8). All 16 fixture hashes and exclusive locks passed.

A local comparison with the adapter's text_notices accepted all 87,967 valid results and rejected 236,861 notice mutations. Inputs included every one- and two-byte string, restricted UTF-8 continuations, twelve controls across word boundaries, 20,000 mixed pages and dense pages sized 8,191 to 8,195. For a local cost check, time usablePage on the first fixture page, 8,192 ASCII bytes, 8,195 FF bytes and 4,096 U+061C scalars. Median microseconds per check over eleven alternating batches of 700 after warmup in Node went from 11/10/11/10 to 27/25/44/154 respectively. These are per-reply checks only.

## Expected Files

Desktop API, App interaction tests and this task.

## Risks

Confusing byte offsets with UTF-16 indices, splitting malformed chunks incorrectly, accepting signed or truncated masks, or rejecting a valid page cut.

## Open Questions

None.

## Review Focus

Agreement with the Rust adapter, constant space, both source paths and error containment.

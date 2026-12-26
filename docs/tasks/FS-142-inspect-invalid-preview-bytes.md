# FS-142: Inspect invalid preview bytes in the original sample

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Verify the first invalid UTF-8 sequence of a logger or message preview directly in the original bytes.

## Context

FS-140 and FS-141 expose precise first-sample offsets. Manually typing a large number is error prone. The current page's first invalid byte may instead belong to unrelated context, or even to a different occurrence of the pattern.

## In Scope

Add an explicit action to each affected header detail. Reuse the existing exact byte marker in the first sample's hex view and its local and remote navigation rules.

## Out of Scope

New buttons in the pattern list, changes to page-level warnings, additional diagnostics or commands, a new source index, automatic reads, dependencies, large-log runs and release work.

## Dependencies

Verified FS-141, FS-066 byte navigation, FS-069 and FS-104 field ranges, FS-075 retry and FS-103 terminal recovery.

## Technical Constraints

Use the first invalid offset from the relevant preview as an opaque decimal string. Keep the existing sample-relative page identity, request key and stale-response handling. Retain the 8 KiB page policy. Do not derive an index by searching rendered text.

## Acceptance Criteria

- Give only affected details a keyboard- and pointer-accessible action identifying the field and first sample. Keep both notices readable and pattern buttons free of nested controls.
- Activate the first global sample, switch to hex and focus and reveal the exact byte inside its field. Keep the current group and minute. Distinguish the page's first invalid byte and the selected target, including coincident and later sequences.
- Reuse the current first-sample page, including repeated actions. Otherwise use one source_at_byte for the first sample with the exact offset, including from Last and with large coordinates. Preserve adjacent byte and page navigation.
- Clear obsolete evidence on pending or failed reads. Retry the same target and respect deliberate focus changes. A superseded response cannot overwrite a newer selection or move focus. Preserve file-change recovery and existing header-edge behavior.

## Test Cases

Both fields on one page, literal replacement, distinct page warning, repeats, address above Number.MAX_SAFE_INTEGER, Last to First, retry, user focus move, obsolete response, compact and two-column windows.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs142-nav-1
git diff --check
```

Check an actual small Windows fixture against the preceding build. Verify local and remote requests, hex bytes, keyboard and pointer activation, focus and visibility. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All commands passed, including 261 frontend tests, 46 portable driver tests and 124 Windows navigation checks. Two new tests first reproduced the missing actions. A simulated offset of 9007199254740993 stayed exact through retry, a late reply was discarded and a repeated pending jump made just one request before a changed-file response retired the evidence.

A 17,066-byte Logback fixture contained five groups repeated in two minutes. At 660×520 and 691×520, FS-141 showed 12 affected details out of 20 without direct actions. The new build passed 16 keyboard and 12 mouse jumps. Sixteen local jumps issued no calls and 12 remote jumps each requested one exact byte in First, eight from Last. These included a logger at byte 8262 and a message at 8299 on opposite sides of a sample page boundary. All 40 source responses matched the input. The marker stayed visible and the reader focused across 28 jumps and 16 adjacent-byte steps. The temporary comparison initially expected sequence stepping for a page with only one invalid sequence. After checking for its absence on such pages and its position on pages with multiple sequences, the full comparison passed.

## Expected Files

Investigation view, its frontend tests and this task. Adjust desktop styles only if layout checks require it.

## Risks

Using the wrong occurrence, confusing a page's first malformed sequence with the field finding, rounding offsets and late replies stealing focus.

## Open Questions

None.

## Review Focus

Exact target, page ownership, reuse, pending state, retries and focus.

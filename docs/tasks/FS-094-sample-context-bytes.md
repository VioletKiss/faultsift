# FS-094: Inspect the bytes immediately outside the selected sample

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let a reader check exactly where a logical event begins or ends without typing a long file offset or paging through a large stack trace.

## Context

FS-059 displays the entire half-open sample interval, FS-066 locates a file offset and FS-080 steps from a confirmed byte. Verifying what sits immediately outside a sample still requires subtracting one from its start or copying its end. Making both endpoints of the printed range clickable would give different membership at either end and interfere with selecting the coordinates. Place two explicit context actions with the file offset input.

## In Scope

Use the existing hex locator to show the byte before or after the current global sample. Support precise boundary feedback, draft handling, keyboard and pointer activation, and compact layouts.

## Out of Scope

New commands, different event boundaries, searching, bookmarks, line indexes, keyboard shortcuts, new dependencies or changes to progress, scanning or file access.

## Dependencies

Continue FS-093. Retain FS-059 ranges, FS-066 addressing, FS-075 read recovery, FS-080 stepping and FS-092 checks.

## Technical Constraints

Use sampleStart minus one and sampleEnd from the current evidence. Compute with BigInt and pass canonical decimal strings. Disable absent destinations. Keep each in-page action local and use one source_at_byte read for any off-page action. Never derive addresses from pages, the current marker, rendered text or an edited input.

## Acceptance Criteria

- Offer clearly distinguished actions for the two outside bytes on any loaded page. Include precise offsets or the reason for unavailability. Disable the corresponding side at byte zero or EOF and never wrap.
- Show the target in hex with its exact byte value and outside-sample status. Focus and reveal it. A direct action replaces an invalid or edited draft even if the same byte was already confirmed. Preserve manual validation and ordinary single-byte steps across the sample boundary.
- Keep the selected sample, pattern and minute. On a sample switch update both actions from the new range. Hide unavailable content during loads and failures. Retry the same offset and ignore late responses or focus changes as for a manual jump.
- Keep the full ranges readable and selectable. Fit both compact Windows sizes without horizontal overflow.

## Test Cases

A single-byte file, a whole-file sample, one or both file edges, offsets beyond 2^53, context-only and mixed pages, a multi-page event, switching samples, malformed bytes, line terminators, repeated destinations, delayed reads and retry.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs094-nav-1
git diff --check
```

Exercise a small synthetic multi-page Windows fixture with pointer and keyboard at 660 × 520 and 691 × 650. Derive the expected bytes from the input and verify reveal, ownership and layout. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

All 129 frontend tests and 18 driver tests passed. The Windows build passed the standard 50 checks and, at each size, 15 context checks and 72 single-byte regression checks. With the standard 38,543-byte fixture, select the pattern at 00:03 and keep its global first sample at 00:17. The context actions located LF at 206 and 0x31 at 37,807. Arrow steps returned to sample bytes 207 and 37,806. On the last sample the predecessor was LF at 38,174 and the successor was disabled. The input hash was unchanged.

The first local context probe observed the timeline selection before the scoped pattern row finished loading. The corrected probe waits for both before checking counts and using the controls.

## Expected Files

Desktop byte jump, investigation wiring and styling if needed, frontend tests and this task.

## Risks

Off-by-one errors at the exclusive end, rounding a long offset, confusing the adjacent marker and sample controls, stale edited drafts and unexpected form submission.

## Open Questions

None.

## Review Focus

Exact offsets, bounded local and remote-page reads, focus, page transitions and file edges.

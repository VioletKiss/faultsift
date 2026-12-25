# FS-112: Identify the UTF-8 unit containing a located byte

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Distinguish a byte inside a valid non-ASCII character from a byte in damaged UTF-8 while inspecting original evidence.

## Context

The same 0x95 can be the second byte of U+754C or a stray continuation. The FS-079 readout describes the raw byte. Decoding that byte alone, counting replacement characters or relying on the first warning would not identify the containing sequence. The current page already includes the invalid starts needed to distinguish these cases.

## In Scope

Extend the confirmed byte status with the containing code point or invalid sequence and one-based byte position, using page-local evidence. Check equivalence with the existing text selection boundaries.

## Out of Scope

Changing the interpretation of a page boundary, the first encoding notice, the bytes, decoding in the original pane, navigation, IPC, backend data, additional reads, commands, dependencies or permissions.

## Dependencies

FS-079 raw values, FS-080 stepping, FS-090 invalid starts, FS-091 direction controls, FS-109 selection ranges and the verified FS-111 reader.

## Technical Constraints

Use only the current adjusted evidence page. Inspect at most three neighboring byte positions on each side of a confirmed byte. Decode at most one complete valid scalar, preserving a BOM. Use the Rust invalid-start metadata including bit 31. No prefix scans, per-page lookup tables, retained metadata across pages or new focus stops.

## Acceptance Criteria

- Keep every existing raw value and ASCII description. For a high byte in a valid scalar show its uppercase U+ code with at least four digits and the byte's position and length, including a literal U+FFFD, BOM and direction controls. Do not emit raw non-ASCII log characters into this status.
- For each byte in an invalid chunk show invalid UTF-8 and the position and length within that page-local chunk. Keep adjacent chunks distinct, including stray continuations and truncated tails. Keep the independent first warning and counts unchanged.
- Use only the confirmed marker. Keep the exact address, scope, range, keyboard and pointer behavior, original bytes, focus and marker visibility. Draft edits cannot move the readout. Remove it with the marker on a page change, failure, retirement or return to text. Honor a current retry and ignore late results.
- No extra calls or reads. Keep the status and actions usable at compact and wide widths. When revealing a focused target, bring a clipped status back into view if it fits above the marker. Respect the replacement banner and keep priority on the marker.

## Test Cases

Two-, three- and four-byte characters, shared continuation values, word boundaries, adjusted page edges, literal and malformed replacements, mixed controls, file end, sample and context, range endpoints, offsets above 2^53, pending replies and drafts.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs112-nav-2
git diff --check
```

Differentially compare the actual mapper to Rust UTF-8 chunks on bounded synthetic inputs. Use a small Windows WebView2 fixture at 660×520 and a wider size to compare old and new behavior, positioning, calls and exact contents. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Three readout cases failed on FS-111. A fourth reproduced a clipped status before the scroll correction. All four passed on the final build, along with formatting, lint, type checking, all 164 frontend tests, 32 driver tests, both builds and diff checks.
- The TypeScript mapper agreed with Rust for 7,981,786 positions on 427,743 synthetic pages including all 1,112,064 scalar values, 1,755,696 invalid bytes and 100 maximum-size pages. Instrumentation observed at most four distinct byte positions per call, within three of the target. Only valid high bytes triggered decoding. A separate 3,453,110 simulated selections still matched Rust byte bounds.
- Windows used the same 16,500-byte fixture on FS-111 and the updated executable at 660×520 and 1280×768. The first implementation left five compact readouts above the viewport, including two already clipped on FS-111. After adjustment, all 68 high-byte readouts per size were visible without scrolling. Each size passed 81 checks with unchanged bytes, events and six explicit page changes. Both sizes covered a complete scalar at 8,189 and malformed chunks on either side of 16,384.
- The final executable passed 89 navigation checks and both 39-check keyboard return runs at 660×520 and 691×650.

## Expected Files

Desktop byte readout, selection helper, investigation view, tests, styles if needed and this task.

## Risks

Reading across malformed chunk starts, dropping a BOM, mistaking a valid replacement for damage, displaying a raw control, losing the selected byte below wrapped controls or retaining stale context.

## Open Questions

None.

## Review Focus

Bounded work, chunk identity, accurate offsets, independent notices, lifecycle and compact layout.

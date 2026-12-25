# FS-079: Inspect the byte value at an evidence offset

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Allow an investigator to distinguish an invisible separator, a printable ASCII byte and a non-ASCII byte while checking a specific position in the original evidence.

## Context

FS-066 marks the hex pair at the located offset. FS-057 reports the first invalid UTF-8 position. A reader still has to infer what a pair such as 0d represents. Decoding an isolated byte as UTF-8 could display a replacement character for part of a valid multibyte scalar. Use the raw bounded page for a single byte readout beside each existing location.

## In Scope

The current located byte, the first invalid UTF-8 byte in the displayed page, localized formatting, tests and existing desktop smoke assertions.

## Out of Scope

Changing decoding, detecting character sets, changing text or hex content, new controls or navigation commands, indexing or parsing, new dependencies or permissions.

## Dependencies

Continue FS-078 and preserve FS-057, FS-066 and FS-069 location, warning and marker semantics.

## Technical Constraints

Use only the page-local index already used for each marker. Keep decimal file offsets exact. No additional file or IPC requests, page passes, per-byte elements or retained evidence. Never insert control characters in the readout.

## Acceptance Criteria

- Show two lowercase hexadecimal digits with a 0x prefix, the unsigned decimal value and a short explanation. Identify NUL, TAB, LF, CR, ESC, space and DEL, other ASCII controls, and printable ASCII. Treat higher bytes as non-ASCII bytes without interpreting an isolated byte as a character or an encoding error.
- Tie the readout to the confirmed marker, including offset or value zero, sample and context, very large offsets and repeat jumps. Editing and invalid drafts do not change that value. Ordinary navigation, switching back to text or changing sample clears it with the marker.
- The existing invalid UTF-8 notice shows the specific offending byte independently of any other located byte. No stale readouts on loading, errors or superseded results. Keep all existing ranges, sample and class spans, raw bytes, focus and scrolling. Compact windows can wrap the status without horizontal overflow.

## Test Cases

Control bytes, ASCII punctuation, UTF-8 lead and continuation, malformed bytes and invalid notice, end of file, exact decimal offsets above 2^53, repeated and failed jumps, mode changes and multiple samples.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --check docs/acceptance/desktop/navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs079-nav-1
git diff --check
```

Use a small binary Windows fixture at 660 × 520 and 691 × 650. Check the readout against the original bytes inside and outside the sample, the independent invalid-byte notice, marker clearing, and layout. Use a fresh directory for repeated runs. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The 45,891-byte Windows fixture passed 46 checks in each window. It included controls, punctuation, a multibyte scalar crossing a nominal segment boundary, invalid bytes and a truncated sequence at EOF. The final byte showed 0x9f (159) separately from the invalid sequence start 0xf0 (240). Both sample changes and a return to text cleared the located value. The same executable passed the 33 standard checks. All 88 frontend and 13 driver tests passed.

## Expected Files

Desktop byte jump, investigation view, styling, frontend tests, navigation driver assertions and guide, task record.

## Risks

Confusing a value with its offset, mislabeling a continuation byte as invalid, rendering a literal control, treating zero as absent, changing decoded text or keeping a stale value.

## Open Questions

None.

## Review Focus

Raw byte identity, independent reference values, stale results, bounded rendering, exact evidence and accessible feedback.

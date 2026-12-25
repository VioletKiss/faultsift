# FS-091: Inspect successive direction controls in an evidence page

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Let an investigator inspect the next or previous direction control and identify its stored scalar and bytes, including controls on either side of a malformed sequence.

## Context

A page may contain several invisible controls. An offset and code for the first cannot explain the positions of those that follow. The existing FS-090 page bitmap represents exact starts at bounded cost. Reusing this for verified controls avoids sending a list of objects or asking React to rediscover positions from decoded text.

## In Scope

Retain all valid FS-084 control starts on a page with multiple controls. Provide count, navigation and a visible code for a confirmed control target. Share the bounded page navigation logic with FS-090 while keeping the two finding types separate.

## Out of Scope

Adding new character categories, inferring pairs or malicious intent, reordering text, changing previews, searching the whole file, new commands or permissions, dependencies, parser changes or additional source reads.

## Dependencies

Continue verified FS-090. Keep FS-084 classification, FS-085 visible labels, the first direction control action, FS-080 byte steps and FS-090 sequence navigation.

## Technical Constraints

Reuse the existing Rust traversal and the adjusted evidence page (at most 8,195 bytes). Use at most 257 additional u32 words only when multiple controls occur. Keep both arrays below 6 KiB of serialized JSON combined. Render a constant number of controls and markers. Only read scalar values at Rust-verified starts in the current page. No document-wide collection, new IPC call or timer.

## Acceptance Criteria

- Keep the exact first index and scalar. Recognize the same 12 controls as FS-084 and preserve all starts across malformed chunks, adjusted pages and mixed two- and three-byte controls. Ignore escaped text, ordinary RTL letters, unrelated marks and malformed lookalikes.
- On pages with multiple controls, state the count, move strictly forward or backward from the confirmed byte or first control, and disable each unavailable direction. Identify a matching target by ordinal and U+ code. Show no raw control in the notice. Keep single and absent cases compact.
- Reveal the exact first byte in hex with the file address, value and sample membership. Preserve the original text, highlights, initial direction action and separate invalid sequence count and links. A continuation byte is not a start. Ignore draft edits.
- Keep keyboard and pointer operation, focus, compact layout and session, page and sample identity. Clear obsolete information on loading, failure, retry and replacement. Keep existing reads unchanged.

## Test Cases

Adjacent controls, all 12 values, byte zero, a word edge, adjusted page boundary, both sides of invalid sequences, truncated bytes, noncontrols, dense pages, sample and context, exact large offsets, stepping across both kinds, current target on a continuation and late results.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs091-nav-1
git diff --check
```

Exercise mixed controls and invalid sequences on a small synthetic Windows fixture at 660 × 520 and 691 × 650. Compare offsets, codes, markers, scope, keyboard focus, layout and original bytes. Require independent review and Windows, Ubuntu and frontend CI for the exact push.

The workspace passed 243 Rust tests and eight child-process checks, plus 122 frontend tests and 15 driver tests. Both maps fit the serialized limit on a dense adjusted page. The frontend verified independent counts and targets above the JavaScript safe integer range.

The previous Windows executable failed the new multi-control check. The updated build passed 77 checks per size on a 46,056-byte fixture and the 37 standard checks. The fixture covered all 12 direction controls, a control at byte zero, both kinds of findings across malformed text, an adjusted page of 8,195 bytes and 4,096 controls on another page. The last of those controls was located at 32,820. The control at 33,901 moved from context to selected evidence on switching samples. Text and hex content matched the fixture.

## Expected Files

Desktop document adapter and tests, typed API, existing reader and styles, frontend tests and this contract.

## Risks

Confusing a continuation byte with a verified start, leaking a raw control into visible feedback, mixing two counts, reusing the wrong page, expensive dense input and conflicting marker or focus changes.

## Open Questions

None.

## Review Focus

Shared iteration, bounds, classification, keyboard behavior, stale reads and exact byte identity on both sides of invalid text.

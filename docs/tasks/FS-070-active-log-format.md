# FS-070: Identify the active format and explain unrecognized logs

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0006, 0008

## Goal

Keep the provenance of the current results clear when selecting a different Java log format. Help users recover from an open with no recognized headers.

## Context

The format control configures a future open. Users can change it while reading an existing sample. A cancelled or failed open leaves the previous document active. Time axis alone cannot distinguish all formats. Use the successful document's profile for the current results and keep the selector independent. A file with no patterns or no valid timestamps can still contain recognized headers. Only a nonempty set of exclusively fallback events justifies the hint.

## In Scope

Two summary fields, the current and next-open format labels, a neutral hint for unrecognized logs and focused tests.

## Out of Scope

Automatic format detection, implicit reopens, file paths, new commands, parser changes, new dependencies and new analysis passes.

## Dependencies

Continue verified FS-069 and preserve the selected evidence. Reuse the completed aggregate and existing four explicit profiles.

## Technical Constraints

Serialize profile using the same names as open_log and noHeaders using exact counts from the completed document. No new file reads or per-event work. Keep the three existing document counters and the current empty and stale states.

## Acceptance Criteria

- Show the active document's actual format. When the selector differs, explicitly identify the next format even on a narrow window. Changing it cannot trigger analysis, disturb the current investigation or replace the document.
- Keep the previous format on cancellation, picker dismissal and failure. Update it on successful replacement. Preserve the selection for future opens.
- For a nonempty file with no recognized headers, suggest checking the format and reopening. Never claim the chosen format is wrong. Keep this hint separate from errors and recovery states.
- Do not show this hint for an empty file, malformed but recognized headers, an INFO-only log or mixed fallback and recognized events.

## Test Cases

All four profiles, no header, valid and malformed headers, partial recognition, empty file, retained evidence across selector changes and unsuccessful opens, successful replacement and recovery.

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
git diff --check
```

Use small Windows fixtures with the release build to check profile changes, recovery and compact layout. Repeat the standard navigation smoke. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The Windows release passed 17 checks each at 660 × 520 and 841 × 650. Switching formats preserved the selected minute, last sample, hex view and scroll position through a failed replacement. A changed file and an empty file both supported recovery. The hint appeared only for the unrecognized input. An INFO event had no timeline bucket and no missing or invalid time. The same executable passed 25 standard navigation checks, eight recovery checks and all four format fixtures.

## Expected Files

Desktop document adapter and tests, API types, app shell, investigation view, styles, frontend tests and this spec.

## Risks

Reporting a pending selection as active, misclassifying valid logs, accidental reads, repeated live announcements or loss of context.

## Open Questions

None.

## Review Focus

Profile provenance, fallback classification, retained session, recovery and bounded work.

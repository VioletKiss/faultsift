# FS-064: Show the selected sample's time to millisecond precision

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0007, 0008

## Goal

Let an investigator distinguish events within one minute and relate the original log time to the timeline while reading deep into a multi-page event.

## Context

The reader shows a bucket start. An event's header may be off screen and a UTC bucket may even have a different calendar date. Re-reading the header would add file I/O. Interpreting arbitrary page text would mistake nearby events for this sample. Use validated components already retained on the selected global sample.

## In Scope

A bounded sampleTime string or null in the existing evidence reply and a clearly labeled sample time beside the minute cue. Presentation is normalized to a space and decimal point. Show UTC with a signed HH:MM offset for explicitly zoned timestamps, treating all zero offsets alike. Clearly identify log-local times.

## Out of Scope

New file reads or commands, OS time conversion, scan or profile changes, ordering samples by time, durations, changing timeline bucketing, keyboard navigation or dependencies.

## Dependencies

Continue the verified FS-063 investigation branch. Preserve FS-052 minute destinations, global sample identity, context browsing, class and byte navigation.

## Technical Constraints

Use the exact same sample as sampleMinute. Keep time metadata independent of surrounding page contents and scope. Format validated fields in the desktop response without reconstructing dates in JavaScript. No raw token cache, additional scan or added work per event.

## Acceptance Criteria

- Show year through milliseconds with leading zeros, explicit UTC offset including sign and minutes where present, otherwise log-local interpretation. Keep the existing timeline minute and membership clear.
- First and last samples use their own timestamp on every page, including context and hex. A missing or invalid time offers neither fabricated clock nor destination.
- Switching samples, loading, errors and stale replies cannot leave the wrong time. Minute jumps preserve the current source and accurate time. Keep compact layouts usable.

## Test Cases

Leading zeros, pre-epoch and date rollover, half-hour or quarter-hour offsets, zero offset, local time, invalid timestamp, reverse order, delayed replies, long samples and context.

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

Check small Windows fixtures for exact times, local and UTC axes, sample changes, compact layout and navigation. Repeat standard navigation. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

The Windows release passed 22 time checks each at 660 × 520 and 691 × 650 using a 30,192-byte Spring Boot Modern log and 138-byte Logback log. The first fixture includes out-of-order samples with offsets on opposite sides of UTC midnight, a multi-page stack, invalid calendar date and three zero-offset spellings. The second uses comma fractions in the same local minute. The same build passed 49 keyboard and 15 standard navigation checks.

## Expected Files

Desktop document adapter, Rust tests, evidence API and reader, frontend tests, task spec.

## Risks

Mixing the timeline axis with the header's local time would shift displayed dates. Displaying an adjacent event's clock would misattribute evidence.

## Open Questions

None.

## Review Focus

Time semantics, precision, bounded reads, source identity and keyboard and minute navigation.

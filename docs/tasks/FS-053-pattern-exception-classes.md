# FS-053: Distinguish failure patterns by their Java exception classes

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0006, 0008

## Goal

Distinguish patterns with the same logger and message but different exceptions. Show the primary exception class and the deepest known class in its primary cause chain alongside the selected evidence.

## Context

The parser and exact pattern key already retain exception status and class coordinates. Parsing the visible text would miss classes outside the current page and could promote suppressed or independent exceptions. A separate read after selection would not help disambiguate rows before selection. Use the existing immutable representative when filling a bounded pattern page. Reuse the returned data for the selected group across minute, sample and source navigation.

## In Scope

Expose the key's existing status and class ranges without changing identity. Add bounded optional previews to group rows, a compact class hint to affected rows and explicit exception details with the selected pattern.

## Out of Scope

A new parser, guessing a root cause, changing grouping or normalization, new scans or indices, changing the 200 ms sampling interval, and jumping to individual frames.

## Dependencies

FS-022 identity, FS-040 bounded pattern pages, FS-049 through FS-052 coordinated pattern and evidence navigation. Start from the verified FS-052 branch.

## Technical Constraints

Use the existing snapshot and bounded preview path on the blocking worker with session validation. Request no additional IPC calls. Limit each class preview to 192 source bytes plus a visible truncation mark. A 20-row page reads at most 40 additional bounded class previews and their UTF-8 boundary checks. Read nothing for absent classes. No work on the open path or storage proportional to stack depth or line length.

## Acceptance Criteria

- Rows without exception evidence have no exception hint. Known classes are visible, distinguishing otherwise similar patterns. Emphasize the deepest primary cause when present and retain the logger, representative message and scope counts.
- The selected pattern shows the available primary and deepest primary cause classes separately. Mark partial recognition explicitly, including cases with no known class. Do not conflate suppressed or later independent exceptions with a primary cause.
- Keep class previews bounded with truncation visible, fit 660 px, and render only as text. Keep exact identity, evidence bytes, pagination and minute scope behavior unchanged.
- Retain selected pattern details across coordinated navigation, replace them when another group is selected and remove them with obsolete evidence. Ordinary pattern page error recovery applies.

## Test Cases

No exception, primary only, nested causes, suppression and independent blocks, partial evidence, identical logger/message with differing classes, long class names, filtered versus global rows, sample changes and narrow layout.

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
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Exercise a small synthetic Windows release fixture at 660 × 520. Check distinct classes in rows, details, partial recognition and raw evidence during minute navigation. Require independent review and exact Windows, Ubuntu and frontend CI on the pushed commit.

Use one logger and one header message. Include two distinct primary chains, a primary alone, partial evidence with and without a class, two classes differing after the same 192-byte prefix, and a plain error. Repeat one chain in another minute. Expect eight distinct rows for nine events. Compare the long first sample in hex at its tail and verify the cause remains the same when moving to the second occurrence.

## Expected Files

Core pattern key and tests, desktop document and tests, API types, investigation view, styles, frontend tests and this task.

## Risks

Two class previews can share a prefix. Truncation must be visible. A class is diagnostic evidence and does not prove an incident's root cause. Reading every stack frame to render a page would be unbounded.

## Open Questions

None.

## Review Focus

Exact representative fields, primary chain semantics, bounded reads, data isolation and evidence preservation.

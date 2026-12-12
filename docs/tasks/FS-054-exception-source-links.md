# FS-054: Locate exception classes in the representative evidence

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0005, 0006, 0008

## Goal

Jump from a pattern's primary or deepest primary cause preview to its actual class token in the first sample, even in a long stack with repeated class names.

## Context

FS-053 can show a class that is outside the current source page. Text search for that name could land on a header, suppressed exception or unrelated frame. The exact class ranges retained by the representative belong only to the first global sample. Use them to calculate a target page and clip the class highlight to each returned first-sample page. Do not reuse these positions for the last occurrence.

## In Scope

Enrich the two optional class previews with their first-sample page numbers. Return at most two local class spans in the existing evidence reply. Provide explicit first-sample actions and visually distinguish the exact bytes within the current sample highlight.

## Out of Scope

Changing parser or pattern identity, indexing frames or last-sample class positions, searching class names, new file passes, new commands, resource or progress interval changes.

## Dependencies

Use the verified FS-053 branch, including the FS-051 reader and FS-052 sample time cue.

## Technical Constraints

Calculate destinations relative to the first sample with existing 8 KiB page arithmetic in Rust. Intersect the precise token ranges with the UTF-8-adjusted page and selected sample. Only resource-bounded page indices and local byte indices use numbers. Preserve decimal whole-file offsets, existing source reads and preview caps. No additional raw reads for annotation.

## Acceptance Criteria

- Each known class offers a keyboard action explicitly targeting the first sample. Missing classes have no action. Partial evidence keeps known actions.
- Jump to the start of the true token, switching from last to first if needed and retaining the minute scope and hex choice. Reveal the token and focus the source unless the user moved focus. Repeating a destination on the ready page does not re-read it.
- Highlight only the intersecting class bytes in first-sample evidence. Preserve original text, hex spacing and the complete existing sample selection, including when a token crosses a page boundary. No such annotations in last-sample or unrelated context.
- A failed read can be retried; a superseded jump must not surface stale content, a stale error or unwanted focus. Preserve direct sample-tail navigation.

## Test Cases

Two classes on one page, a cause several pages later, exact boundary and split class, repeated text outside exception metadata, partial evidence, invalid bytes nearby, UTF-8 before the class, unrelated pages and last sample, retry and late replies.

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

Exercise a Windows release build with small synthetic stacks at 660 × 520. Check text and hex bytes against the fixture, keyboard positioning, scoped minute retention and global sample switching. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

For a focused check, precede the first sample with another event and place the deepest primary cause class at relative byte 32,759. Repeat the name in preceding text and a suppressed branch. Jump from the last sample to the cause. Expect the first nine class bytes highlighted on the fourth page and the remainder on the fifth. Verify the complete surrounding text and hex, then try the primary action with the same minute filter.

## Expected Files

Desktop document and tests, typed API, evidence and exception views, styling, frontend tests and this task.

## Risks

Pattern identity does not guarantee identical positions in each occurrence. A preview can be shorter than the original token. Byte indices cannot be used as JavaScript string offsets.

## Open Questions

None.

## Review Focus

Correct provenance, exact local spans, bounded resources, presentation fidelity, focus and obsolete requests.

# FS-040: Desktop investigation workflow

- Status: Completed on feature branch
- Owner: Codex
- Roadmap stage: M6
- Related ADRs: ADR-0001, ADR-0003 through ADR-0008

## Goal

Investigate a huge local Java log from file selection through a timeline interval, matching patterns and original evidence in the Windows and Ubuntu desktop shell.

## Context and dependencies

M1 supplies a stable snapshot with bounded reads. M2/M3 provide logical-event and line coordinates. FS-022 supplies exact groups and samples, and FS-030 supplies sparse time and group activity. [ADR-0008](../adr/0008-desktop-investigation-session.md) defines the desktop contract.

## In scope

Native local file selection, explicit profile, background analysis with cancellation, summary and empty/error states, time-axis-labelled timeline, one-bucket pattern filter, whole-file first/last sample navigation and segmented source reads. No path or log content leaves the local application.

## Out of scope

Release packaging, multi-file correlation, full-text search, export, profile inference and live tailing.

## Technical constraints and acceptance

- The webview holds only bounded result pages and one evidence page. Only the native picker grants the adapter a file path.
- Use 16 timeline rows, 20 pattern rows and nominal 8 KiB evidence pages. Preserve large counters/coordinates exactly across IPC.
- Whole-file and selected-bucket counts are distinct. Highlight the original logical event and allow reading before and after it, including across multi-page events and invalid UTF-8.
- Session-bound commands reject stale IDs and changed files. Cancelled/failed opens expose no partial results. Superseded UI requests cannot replace current selections.
- Keep Rust analysis independent of React and Tauri. User-controlled log text is rendered as text.

## Test cases and review focus

Exercise parser-to-desktop projections using real snapshots, empty data, sparse time ranges, last/empty pages, repeated groups, invalid groups/buckets, global samples outside a filter, long and binary evidence, file modification, cancellation and reopening. Exercise the React user flow with the IPC boundary substituted, including late responses. Check keyboard access and narrow windows. Validate the built desktop entry point.

## Verification

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
git diff --check
```

Independent review and Windows/Ubuntu CI for the exact pushed commit.

## Completion evidence

Implementation commit `d7453e84c3f23e7e79189bf7f9e5d6952d7b92d6` on `feature/fs-040-desktop-investigation` passed the verification commands above. Seven Rust adapter tests and four React tests cover session replacement, early cancellation, stale reads, bucket filtering, sample selection and exact byte windows. Independent re-review returned PASS. Windows Rust, Ubuntu Rust and frontend quality all passed for this commit. [GitHub Actions run](https://github.com/VioletKiss/faultsift/actions/runs/48924115162).

The Windows desktop binary was built with the production web assets. A scripted check opened a 67,633,387-byte synthetic log through the system picker with Ctrl+O at a 660 × 520 webview viewport. It selected the second minute, verified one occurrence in the bucket and two globally, opened both samples, checked the last sample on line 3, read the next 8 KiB of the long event, returned to the sample, switched to hex and closed the file. Ubuntu verification covered compilation and automated tests.

## Expected files

Desktop Rust adapter and configuration, React views and tests, bounded representative field accessors, lockfile and project decision records.

## Risks and open questions

Resource limits can reject unusually high-cardinality logs. Byte-window navigation avoids expensive indexing of giant lines. No open product decisions.

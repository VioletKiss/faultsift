# FS-176: Locate the most repeated whole-file pattern

- Status: Implemented
- Owner: Codex
- Related ADRs: 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Reach the most frequent repeated pattern and inspect its evidence even when it lies beyond the first unfiltered page.

## Context

FS-061 deliberately limited its shortcut and pattern-page target to a single minute. The unfiltered list can span hundreds of pages in first occurrence order. A winner for one minute may be less common overall, and untimed occurrences are absent from every minute. Extend the navigation to the whole-file view with a separate target in the existing document summary. Keep the minute-specific response and behavior intact.

## In Scope

Find a single first maximum among the exact global groups in core. Cache it on the desktop document and send globalMostFrequent on the open and recovery summary. Use the existing pattern jump behavior in the global view. Check keyboard focus, ties, retry and stale replies.

## Out of Scope

Ranking, sorting, anomaly detection, new commands or views, more sampling, additional file reads to compute the target, per-event bookkeeping, parser changes, new dependencies and large scans.

## Dependencies

Verified FS-175 desktop, FS-061 scoped jumps, FS-174 preview provenance and existing M4 and M5 results.

## Technical Constraints

Run a single constant-space pass over borrowed group counts on the blocking worker after aggregation. Desktop has at most 16,384 groups. Never scan the file, all time buckets or the pattern set on each page or recovery. Keep u64 counts exact and send decimal strings. Preserve the existing minute response, 20-row pages, cancellation and 200 ms progress behavior.

## Acceptance Criteria

- On a loaded whole-file page with multiple groups and at least one repeated group, show a clearly global action and exact occurrence count. Include untimed events. Suppress it for empty results, a single group, only singletons, loading, failure and any minute filter.
- Ties explicitly identify a shared maximum and resolve to the earliest group in file order. A later higher count clears an earlier tie. Original order, indices, page sizes and timeline scope stay unchanged.
- Select, focus and reveal the right row, load normal evidence and activity and retain the last sample or hex view on repeat. No page request for a same-page target. Jump directly to a distant page with no intermediate requests.
- Page errors use existing retry. A stale response must not override a new scope or steal focus. Minute actions continue to use only bucket counts, positions and tie state.

## Test Cases

No results, singleton groups, repeats in a sole group, invalid dates, an entirely untimed winner, a different minute winner, ties spanning pages, exact large counts, same-page repeat, delayed and failed target pages, switch to a minute and return.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs176-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs176-recovery-1
git diff --check
```

On Windows compare the verified FS-175 build and the new one on small synthetic data at 660 × 520 and a two-column size. Include a global winner beyond page one, keyboard activation, first and last evidence, ties and a different minute winner. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed, including 275 Rust tests, 369 frontend tests, 84 portable navigation tests, all 157 Windows navigation checks matching FS-175 and recovery across four profiles. Both desktop summary tests and the new same-page jump test failed before implementation and passed afterwards. No dependency changes.

Two FS-175 controls lacked the file-wide action. Four isolated Windows WebView2 runs used 43 groups at 660 × 520, 691 × 520 or 1280 × 768. In 3,355 bytes, group 43 (one-based) led with five untimed occurrences. In 3,631 bytes, group 40 tied with group 43. Keyboard activation selected and focused group 43 on page three or group 40 on page two directly. Each case issued just one additional pattern page request. Repeating the jump retained last-sample hex evidence without new commands. Selecting the minute then jumped to group two with three occurrences. Reset restored the global action.

The local comparison followed the existing half-pixel row visibility tolerance after observing a 0.1875 CSS pixel rounding difference at the bottom edge of the baseline. It checked both list and window bounds, hit testing, sample content, counts, focus, scope and requests. Input hashes and exclusive reopen checks passed. Probes and fixtures stayed under target.

## Expected Files

Core timeline and tests, desktop document and Rust tests, frontend API, Investigation view, App tests and this contract.

## Risks

Confusing a bucket position with a global group index can open unrelated evidence. Using only occupied minutes drops untimed events. Recomputing per page would introduce avoidable work.

## Open Questions

None.

## Review Focus

Exact global counts, scope and tie semantics, bounded computation, cached summary, focus ownership, stale replies, retries and no change to scoped jumps.

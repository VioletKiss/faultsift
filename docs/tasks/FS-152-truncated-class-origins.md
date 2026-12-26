# FS-152: Distinguish truncated exception classes in pattern results

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Tell apart rows with the same logger, representative message and visible exception classes before selecting the first sample.

## Context

Two class names may first differ beyond the 192-byte preview. Their row hints and accessible names can be identical. A shared cause can even hide both truncated wrappers. Matching previews cannot prove that the classes are equal. Reading additional suffixes would still leave collisions in the middle of long tokens. The adapter already holds the exact class ranges for the global first sample.

## In Scope

Expose the decimal class start for each genuinely truncated preview. Name the role and origin in the pattern button. Retain the existing class hints and original-source actions.

## Out of Scope

New file reads, larger name previews, new commands, core or identity changes, changing ordinary labels or reader controls, dependencies, large-log benchmarks and release work.

## Dependencies

FS-053 and FS-054 exception evidence, FS-105 and FS-106 class hints, FS-108 class ends, FS-139 message origins and the verified FS-151 desktop chain.

## Technical Constraints

Use only validated class ranges and existing page data. Return optional truncatedStart on the class preview as a decimal string, without conversion to a JavaScript number. No inference from an ellipsis, endPage, a rendered width or a nearby field. Keep the maximum 20 rows, two class previews per row and 192 source bytes per class. Keep scan, sample and query behavior unchanged.

## Acceptance Criteria

- For a primary or deepest cause beyond 192 bytes, label the truncated class preview and show the exact start byte of its token in the global first sample. Include each affected role, even when the primary hint is omitted behind a shared cause. Preserve all digits, including above the safe integer limit.
- Preserve compact rows for absent or complete classes, including a complete class across source pages. Keep partial status, names, titles, counts, warnings, field origins and class start and end actions.
- Verify distinct visible text and accessible button names for equal prefixes. Scope to a later minute and retain the first origins. Navigate with the keyboard and select the correct original class bytes.
- Keep compact and two-column rows readable without horizontal overflow or new focus stops. Check combined warnings, long offsets and counts. Preserve navigation smoke coverage.

## Test Cases

192 and 193 bytes, short split token, global and minute scope, nonzero first sample, direct and wrapped exceptions, shared cause, both roles truncated, multibyte header, missing or partial evidence, large decimal offsets, repeated patterns and keyboard selection.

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
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs152-nav-1
git diff --check
```

Compare the previous and current Windows builds with a small synthetic log, checking the button text and accessibility tree against fixture byte positions. Test extreme display values separately. Require independent review and Windows, Ubuntu and frontend CI on the exact pushed commit.

## Local Evidence

All listed checks passed, including 263 workspace tests, 269 frontend tests, 53 portable driver tests and 136 navigation checkpoints on Windows. Both new frontend tests failed on the previous rendering. The adapter tests check the 192-byte boundary, a short split class, two truncated roles and groups repeated in reverse order in a later minute.

A 6,612-byte Spring Boot Modern fixture contained eight groups repeated in a second minute. Each pair shared 196 class bytes before diverging. We compared direct exceptions, long wrappers behind a common cause and long causes under the same wrapper. Across 660×520 and 691×520 in both scopes, FS-151 had identical visible row text and accessible button names for all 12 pair comparisons. The new executable had none. The shared-cause pair showed primary offsets 838 and 1286. A separate row showed both 2616 and 2882. All 32 keyboard selections per build matched the first sample, full source bytes, class annotations and end actions. Filtering kept those origins and changed the counts from 2 to 1 / 2.

A layout-only check on a separate Logback fixture combined both truncated roles, direction warnings, invalid bytes and truncated headers. All 42 combinations of six widths and seven substituted pairs of counts and offsets fit the list and kept the origin text and digits intact. The tallest row took 299 pixels of 321 available. These substitutions did not measure large-file processing.

## Expected Files

Desktop document adapter and tests, TypeScript API, investigation UI, styles and focused tests, and this contract.

## Risks

Mislabeling a split class, stale scoped origins, losing digits, mistaking a position for class identity or clipping a tall row.

## Open Questions

None.

## Review Focus

First-sample provenance, precision, independent role labels, accessible selection, bounded reads and layout.

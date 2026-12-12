# FS-059: Separate sample and page byte ranges

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0003, 0006, 0008

## Goal

Make it clear exactly which bytes belong to the global sample, even while looking at surrounding events.

## Context

The reader shows sample line numbers next to the byte range of the current page. The two can refer to different events. A selection can cover just part of the page, all of it, or none. The clipped highlight alone cannot recover the event bounds, especially after UTF-8 boundary adjustment. Rust already holds the complete event range for each sample.

## In Scope

Return exact sample bounds in the existing bounded reply. Present sample and page intervals separately and account for selected and surrounding bytes. Update desktop acceptance probes to verify both sets of coordinates while keeping the original v0.1.0 builds verifiable.

## Out of Scope

New queries or permissions, a line index, reconstructing page line numbers, changing event or segment boundaries, progress or memory limits, re-running large log benchmarks, or revising historical acceptance results.

## Dependencies

Build on the reviewed FS-058 reader including FS-057 encoding feedback and FS-055 desktop checks.

## Technical Constraints

Use two decimal strings from the existing sample byte range and the existing clipped indices. Use zero-based file offsets and half-open ranges. Keep line numbers one-based and inclusive. Do not derive sample bounds from page numbers, decoded text or JavaScript floating point. No extra file reads or unbounded work.

## Acceptance Criteria

- The sample row shows the actual sample lines and its complete byte interval on all pages. A separate row gives the current page byte interval, its selected byte count and context byte count. State the byte convention clearly.
- On a context-only page show that the entire page precedes or follows the sample even for a one-segment sample. On a mixed page count only the intersecting bytes. Keep segment controls for long samples only.
- Use the correct first or last sample across navigation in text and hex. Keep original bytes, marks, encoding feedback, activity and minute selection. Hide stale ranges during loading, failures and replacement.
- Keep large decimal values precise and allow wrapping at compact sizes. Existing acceptance probes must continue checking file bytes, sample lines and current-page boundaries.

## Test Cases

Before and after a short sample, several pages, final partial page with another event, head or tail switch, UTF-8 split and invalid bytes, CRLF, EOF, retry, values above 2^53, and compact desktop.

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
node --check docs/acceptance/v0.1.0/verify_desktop.cjs
node --check docs/acceptance/v0.1.0/verify_profiles.cjs
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Use the Windows desktop navigation and recovery drivers with fresh output directories and small fixtures, plus a compact binary sample. Check the acceptance probes on small inputs, without any multi-GiB reads. Require independent review and Windows, Ubuntu and frontend CI on the pushed commit.

Windows validation used the 37,236-byte FS-057 fixture with extra short-sample context checks (22 checks), navigation (15 checks), and recovery (8 checks and four profiles). The v0.1.0-era FS-045 control build and this build both passed the recovery driver. To exercise the original ASCII evidence verifier, use two identical 227-line Spring Modern ERROR events at minute 1 with CRLF, a primary exception and 225 frames each. The two builds returned identical sample hashes, line intervals, page ranges and context boundaries on the 22,360-byte input. A 17,000-byte mock also rejected 17 individual discrepancies in the old and new evidence formats.

## Expected Files

Desktop response, tests, reader and styles, affected Windows verification scripts and this contract.

## Risks

A large event and a partial page can share either boundary without sharing the other. A short sample can have context outside its only selected segment. Treating the sample range as the current file page in a probe would invalidate the evidence comparison.

## Open Questions

None.

## Review Focus

Absolute offsets, precise counters, short-sample context, clipping and preservation of existing evidence checks.

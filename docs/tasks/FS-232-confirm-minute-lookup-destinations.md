# FS-232: Confirm minute lookup destinations before changing scope

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep a lookup from silently selecting another occupied minute or suggesting a neighbor on the wrong side of a gap. Preserve the existing investigation until a usable response arrives.

## Context

FS-231 confirms the selected minute on the timeline page. It cannot tell whether an otherwise valid selection matches the time submitted by the investigator. The locator already has the requested second and the current timeline size. A malformed successful reply can also reach date formatting or offer no usable choice.

## In Scope

Validate the existing exact and gap variants of locate_minute before navigation or display. Use the current retryable locator feedback and ticket checks.

## Out of Scope

Reconstructing the timeline or proving adjacency by extra reads, changing the host or time parser, new controls or permissions, dependencies, large logs and releases.

## Dependencies

FS-062 exact minute and explicit gap selection, FS-180 focus, FS-216 visibility, FS-229 blur handling, FS-231 bounded timeline pages and ADR 0008.

## Technical Constraints

Use the nonempty timeline's known total and existing page size. At most three coordinates per reply. No extra command, page probe, timer, scan or sorting. Preserve local and UTC axes, 200 ms progress and existing evidence lifetimes.

## Acceptance Criteria

- An exact reply contains only the submitted minute. Gap choices are strictly earlier or later as labeled. Require whole renderable minutes, safe in-range pages, mutually consistent reply variants and feasible neighboring pages, including one-sided edges.
- On an unusable reply show a safe retry in the locator. Retain the draft, scope, pattern and evidence. Do not fetch a destination, choose a neighbor or expose diagnostic text. Retry the same request only on activation.
- Continue to accept pre-epoch minutes, zero, exact matches, single-sided gaps and two-sided gaps within or between pages. Retire late replies on edits, blur and replacement. Keep the existing handling of host failures.

## Test Cases

Different occupied exact minute, mixed or missing fields, bad times or pages, reversed or missing neighbors, nonadjacent pages, explicit retry, deliberate gap choice, preserved evidence and obsolete results.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs232-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs232-recovery-1
git diff --check
```

Compare Windows builds on a small synthetic log in isolated WebView2 instances. Alter fulfilled locator replies and check calls, editable text, options, focus, scope and retained evidence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed. The incorrect exact hit failed against FS-231. The candidate passed 518 frontend and 107 portable navigation tests. Windows release SHA-256 `DEF20A102326B1BE24FD74DA85A48719BB7C02EAEAAC73E884F26ACCF5CF73EA` matched 193 previous navigation observations and seven fixture digests. Four recovery profiles passed eight checks.

Use a 33,789-byte Spring log with 48 occupied minutes and a hole at 00:16 on 1970-01-01. At 660×520, 691×520 and 960×700 select 00:00 and open the first pattern's evidence. After the host responds to a lookup for 00:39 substitute another occupied minute, an out-of-range page, a null reply or a mixed exact and gap reply. For 00:16 inject a reversed suggestion, missing field, no options, skipped page, impossible one-sided page or unrenderable time.

None of the ten faults offered locator retry on FS-231. Three triggered page reads, one left loading active and a bad time lost the view. The incorrect exact response changed the scope to 00:38. On the candidate all ten recovered on explicit retry. Two further runs chained four exact and six gap faults. All 20 failed attempts kept the field focused, the draft intact and the same source highlight with no calls beyond the submitted lookups. Valid replies reached 00:39 or offered 00:15 and 00:17 until explicit selection of 00:17. Both controls needed one lookup and one destination page each for timeline and patterns. Editing the draft to 00:22 retired a delayed inconsistent hit. All 28 inputs retained their hashes and allowed exclusive locks.

The checks establish consistency of coordinates and the request. The host remains responsible for finding the closest occupied minutes. No large-file measurements were made.

## Expected Files

Desktop API, timeline and locator, focused frontend tests and this specification.

## Risks

Confusing minute coordinates with ordinal positions, losing useful context, navigating before confirmation or allowing a retired reply to affect a newer search.

## Open Questions

None.

## Review Focus

Coordinate checks, gap direction and page bounds, focus and evidence, late replies, retry requests and no extra reads.

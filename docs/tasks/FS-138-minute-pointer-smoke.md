# FS-138: Detect minute pointer drift in desktop acceptance

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Catch a minute button moving out from under the pointer between selecting and clearing a scope.

## Context

FS-137 found wrong selections at compact widths and after a gap lookup in a taller window. A DOM click on an element cannot demonstrate which row a fixed pointer would actually hit. The existing Windows driver ends with four Logback minutes and four distinct patterns in global scope.

## In Scope

Extend that smoke check with two pairs of trusted pointer clicks, portable negative assertions and a short description of the new checks.

## Out of Scope

Product changes, other gestures, new logs, timing injection, server or CI changes, dependencies, large-log runs and releases.

## Dependencies

FS-135 navigation driver and verified FS-137 pointer stability.

## Technical Constraints

Use the existing WebView2 connection and files. Do not inject a synthetic DOM click, replace IPC, or reposition or refocus between the two clicks. Use bounded waits for the real filtered rows and layout. Remove listeners after each exercise, including on failure. Preserve all previous checkpoints and their order.

## Acceptance Criteria

- In compact view, click the last minute at the same point twice. In a tall two-column view first submit a missing minute to show the earlier option, then repeat the pair. Confirm the intended layout and feedback before input.
- Require the original row, actual hit and trusted events at the original point, full visibility, focus and one Tab stop. Verify the exact scope, filtered pattern and restoration of all four patterns with no selected sample or stale lookup feedback.
- Add portable negative coverage for movement, wrong input or row, premature success, stale state and lost focus. Run the same Windows checks twice and compare the reports with the existing 120 checkpoints. Check both inputs, executable hashes and exclusive file access after exit.
- Confirm the new checks fail on the preceding layout and on the intermediate layout that still collapses the lookup options.

## Test Cases

A 660×520 single column, a 691×1500 window without outer scrolling, 00:03 selected then cleared, no result at 00:04, and a trusted click that would formerly land on another row or miss it.

## Verification

```text
node --check docs/acceptance/desktop/navigation.cjs
node --check docs/acceptance/desktop/patterns.cjs
node --check docs/acceptance/desktop/pointer.cjs
node --check docs/acceptance/desktop/navigation.test.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
pnpm format:check
pnpm exec prettier --check docs/acceptance/desktop/navigation.cjs docs/acceptance/desktop/pointer.cjs docs/acceptance/desktop/navigation.test.cjs docs/acceptance/desktop/patterns.cjs
git diff --check
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs138-nav-3
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs138-nav-4
```

Run the following negative controls separately using the retained FS-136 and pre-review FS-137 binaries. Check failure locations and matching prefixes.

```text
node docs/acceptance/desktop/run_navigation.cjs target/fs137/baseline/faultsift-desktop.exe target/fs138-before-136-b
node docs/acceptance/desktop/run_navigation.cjs target/fs137/locatorOld/faultsift-desktop.exe target/fs138-before-interim-b
```

Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The syntax, formatting, diff and portable checks passed, including 46 driver tests. Two Windows runs on FS-137 produced identical sequences of 124 checkpoints. The original 120 matched the baseline exactly. Both clicks in the compact pair used (315, 488). Both in the tall view after the gap lookup used (166, 593). All four matched the original button, focus, Tab stop, expected pattern rows and trusted event sequence.

Both negative controls exited with code 1 on the original minute no longer being under the pointer. FS-136 stopped at compact selection after 120 checks. The intermediate build with the controls below the list but no locator height reservation stopped at gap selection after 122. Both completed prefixes matched the positive runs. All five reports matched their binaries and both unchanged inputs. Two exclusive open, lock and unlock cycles succeeded on each of the ten files.

Initial review found that the expected viewport size and a matching DOM string alone could not prove the panel layout or the visibility of the gap option. The driver now checks the two panel rectangles and the option's dimensions, position, availability, visible label and actual hit target before clicking. Two additional runs with temporary driver copies forced side-by-side panels at compact width and hid the options in the tall window. The new preconditions rejected them after 120 and 122 checks respectively. All seven final reports matched their binaries, fixtures and expected prefixes. All 28 exclusive file checks passed.

## Expected Files

Desktop navigation driver, pointer helper, portable tests, desktop acceptance README and this specification.

## Risks

Clicking by selector, recomputing a coordinate, stale rows, timing-dependent geometry, losing a pointer event and checking only selection.

## Open Questions

None.

## Review Focus

Fixed coordinates, real hit testing, trusted event order, post-layout assertions, failure behavior and cleanup.

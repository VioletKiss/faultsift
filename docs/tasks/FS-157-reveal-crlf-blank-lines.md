# FS-157: Reveal the same blank line from either byte of a CRLF pair

- Status: Implemented
- Owner: Codex
- Related ADRs: 0004, 0008
- Roadmap stage: Desktop investigation

## Goal

Show the correct line when an investigator leaves hex at a CR or LF in consecutive Windows line endings.

## Context

On FS-156, WebView2 returned the previous line's rectangle for the CR of a blank line after a long stack frame. In a 660×520 window, returning from byte 15721 revealed a rectangle at y=499 on that earlier line while the blank line ending at 15722 was below the window. Both addresses must stay individually inspectable. Measuring the two-character union would also include that preceding line. The LF alone has the intended rendered position.

## In Scope

Choose the text rectangle used for the existing one-shot return from a marked byte. Cover both bytes and nearby nonprinting and multibyte characters in focused regressions and compare real desktop geometry.

## Out of Scope

Changing bytes, text decoding, line scanning, offsets, notices, annotation, selection or clipboard semantics, retaining a marker in text, new controls or queries, dependencies, large logs or release work.

## Dependencies

ADR-0004 physical lines and ADR-0008 bounded original context. Build on FS-099 byte return, FS-109 selection edges, FS-121 continuation feedback and verified FS-156.

## Technical Constraints

Limit the adjustment to the on-screen DOM target in the current page. Use the existing prefix and UTF-16 position calculation with at most one extra byte of lookahead. Do not fetch adjacent pages, trim or normalize rendered text, create additional DOM nodes or keep per-character state. Leave the underlying Line Access rules intact.

## Acceptance Criteria

- With both bytes present, returning from CR reveals the same rendered LF position as returning from LF. Include consecutive empty lines, a line after wrapped text, and the last complete pair on a page. Keep the line and active mode control visible where the renderer supplies a box.
- Raw address, value, selection and marker still refer to the actual chosen byte until switching. Preserve page text and annotations, focus on the mode control and normal marker and draft cleanup. Do not introduce source reads.
- Keep isolated CR, LF without a preceding CR, CR at page end without a local LF and unrelated bytes at their existing destinations. Include malformed sequences and supplementary characters before the pair.

## Test Cases

CRLF on an ordinary and an empty line, repeated pairs, mixed line endings, terminal CR, selection boundaries, malformed UTF-8, text-node boundaries, large decimal addresses, keyboard and pointer returns at compact and wide sizes.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs157-nav-1
git diff --check
```

Compare FS-156 with the new Windows release build on a small synthetic log in an isolated WebView. For each CRLF use the independent position of its LF in the decoded fixture, with the same page, sample, focus, input and source call assertions. Include a scrolling viewport where measuring the CR itself shows the wrong line. Check the existing selection mapper against independent UTF-8 intervals. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

The focused regression failed on the old code by measuring the CR. All listed commands passed after the fix, with 299 frontend tests, 58 portable tests and 140 packaged Windows checkpoints.

Compare 192 switches on 38,543-byte and 6,679-byte Spring fixtures at 660×520 and 1280×768 by keyboard and pointer. Include a pair after a long wrapped line, two and three consecutive CRLFs, LF followed by CRLF, lone CR and LF, a tab, zero-width space, NUL, Chinese text, an emoji and malformed UTF-8. Verify the LF position independently from the last nonempty line, number of breaks and measured line height. In the old build, 20 returns from CR clipped the intended blank line. At byte 15721 the line occupied y=520.66–535.66 in a 520 px window. The corrected return brought it to y=499.66–514.66, matching byte 15722.

All 192 now showed the right line and the focused control. All 56 CR/LF comparisons had identical inner and window scroll positions. Previously 24 inner positions differed by more than one pixel. All 160 controls preserved both scroll offsets. The only source call after opening the first page was the explicit page turn on the larger fixture. Both builds retained identical original content, markers before switching and cleanup afterward.

A separate deterministic Rust UTF-8 chunk comparison using simulated DOM ranges verified 3,453,110 selection intervals, 3,025 rejections and 1,889,710 byte destinations across 323,147 inputs. These included 5,720 CR positions with an in-page LF and 2,244 without one. Local evidence is under `target/fs157lines` and `target/fs157mapping`.

## Expected Files

Desktop investigation reader, frontend regression tests and this contract.

## Risks

Changing the evidence rather than its scroll target, applying the adjustment to an unpaired carriage return, counting a multibyte prefix incorrectly, or mistaking a visible but unrelated line for the target.

## Open Questions

None.

## Review Focus

Evidence identity, separation of the rendered line and the underlying byte, end-of-page bounds, control focus, desktop geometry and comparison to the pre-fix build.

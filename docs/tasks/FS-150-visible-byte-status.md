# FS-150: Keep the byte readout visible at the end of a page

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0007, 0008
- Roadmap stage: Desktop investigation

## Goal

Show the exact byte and its address, value and character details together when investigating the end of a page in a short desktop window.

## Context

FS-112 scrolls the readout into view when that leaves room for the byte. In a 520 px tall Windows viewport, a replacement progress banner and both kinds of evidence notices can consume too much of that space. On FS-149 at 660 px wide the last byte of the second page was visible at offset 16590 but the readout occupied y=28–43 behind a 77 px banner. Moving the window alone would hide the byte.

## In Scope

Let a focused jump use the space available below the readout for the marked hex pane. Exercise real wrapping, status visibility and the existing marker-first fallback.

## Out of Scope

Reordering controls, changing the evidence, status text, sampling or cancellation behavior, extra queries, global scroll listeners, automatic follow after deliberate browsing, new dependencies, release or large-log work.

## Dependencies

FS-066 byte navigation, FS-096 replacement progress, FS-099 text return, FS-112 byte details, FS-114 re-entry, FS-130 and FS-131 visibility and verified FS-149 repeated jumps.

## Technical Constraints

Reserve space from the current layout when revealing a focused target. Use the existing viewport and pane limits. Do not hard-code the height of notices, introduce ongoing measurements or move focus on progress updates. Keep the minimum usable reader and the original page, byte labels, selection, retry destinations and 200 ms interval. Do not change unmarked or text layout.

## Acceptance Criteria

- After a focused jump, allow the full confirmed readout and the marked byte to share the viewport when the minimum pane permits it. Include the last byte, encoding and direction notices, replacement progress, and a failed cancellation with retry. Respect wrapping and existing top clearance.
- Preserve marker priority when there is too little room. Keep existing normal-height bounds and scrolling. Re-evaluate on a fresh reveal, including a return with an invalid offset draft. Do not apply an old height to an unmarked pane, text return or a new page. Do not claim focus on a late response.
- Keep exact contents, byte identity, range feedback, form behavior, session and command sequence. No new reads. The original text line and focused mode action remain available after switching back.

## Test Cases

Short and tall windows, with and without a sticky banner, two notices, a wrapped readout, a final byte and an interior byte, an invalid draft, an oversized status, moving focus away, current-page re-entry and marker removal.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs150-nav-3
git diff --check
```

Compare the verified FS-149 Windows executable and the updated build on a small synthetic Java stack. Use real source and keyboard jumps, with replacement commands simulated in the isolated test document. At 660, 691 and 1280 by 520 check full readout and marker geometry, hit testing, focus, unmodified bytes, text return and calls. Check a taller control. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed, including 267 frontend tests, 52 portable navigation tests and 133 Windows navigation checks. The new focused case failed on FS-149. The final executable SHA-256 was `3cc20d07b01bac5985046157674e2dcd882c755b809ab7436e41ed1e7c178684`.

Compare two 38,543-byte Spring fixtures using the same stack with malformed sequences and direction controls on [8399, 16591). Use a normal reader, replacement progress and a failed cancellation. Only replacement commands were simulated. The keyboard jumps at 660, 691 and 1280 by 520 covered interior and page-end positions, an emoji and malformed input. The old build lost six readouts. All 12 controls at 1280 by 768 kept the same pane heights.

At both compact widths, select [16581, 16591), use Ctrl+Enter, switch ends, resume with a rejected 00 draft, step both ways and return to text. With an ASCII ending, FS-149 lost 22 of 30 readouts. Ending the same page with U+754C instead lost 28 of 30. The final build showed the readout and marker on all 108 comparisons, including 24 wrapped readouts. Page contents, status text, focus and source calls matched. One read reached the second page in each run with no further reads. Records are under `target/fs150` and `target/fs150extra`.

The initial review blocked on clearing the marker. At 660 by 520 with the cancellation alert, an invalid byte near the page end moved to y=603 and the focused return button to y=606. Two focused assertions reproduced the premature reveal. Unmarked destinations now use the restored layout. A separate 691 px check caught the bottom edge of the button at 520.17 px. The return control now has scroll clearance for its focus ring.

With both compact widths and all three phases, verify the first invalid byte 42 bytes from the page end, a sample ending at 16591 and returning to the top of page zero by click or Enter. All 24 destinations were visible and focused after restoring the 330 px pane. The six keyboard returns also showed the full focus ring. No same-page action added a read.

## Expected Files

Desktop reader, styles, frontend regressions and this record.

## Risks

Hiding the byte or reader to fit a long readout, overriding a user's scroll, sizing from stale notices, layout churn on updates or losing the current keyboard destination.

## Open Questions

None.

## Review Focus

Measurement and scroll order, marker precedence, cleanup, focus ownership and reproducible Windows behavior.

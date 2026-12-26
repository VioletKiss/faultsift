# FS-164: Keep the visible byte readout clear of replacement feedback

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the confirmed byte value and its marker readable when opening another file by keyboard from the focused source.

## Context

At 520 px high, the sticky banner can cover the readout as it appears or when cancellation fails. Scrolling the window alone can push a final byte off the bottom. Reserving space for a future open on every jump would unnecessarily reduce the reader. Correct the affected pair only as the sticky area grows.

## In Scope

A previously visible source marker and readout at replacement registration and cancellation failure. Preserve Cancel and retry focus, the retained source and ordinary browsing.

## Out of Scope

Following arbitrary offscreen content, changing the picker or IPC, extra reads, new controls, redesigning the reader, changing normal text layout, new dependencies, release and large-log measurements.

## Dependencies

FS-074 keyboard focus, FS-096 sticky progress, FS-098 cancellation smoke, FS-150 readout clearance, FS-156 resize tracking and verified FS-163 registration.

## Technical Constraints

Use measured bounds including sticky scroll padding. Do not repeat a jump, move focus to correct geometry or add a listener, timer, read, per-byte work or measurements per sample. Keep the existing 200 ms sampling and cancellation order. Scope any temporary state to the registered open.

## Acceptance Criteria

- At registration, account for a newly covered readout from a focused, marked source. Accommodate an expanded cancellation failure when the same pair was still visible. Keep the readout and outlined byte in view together where there is room. Prioritize the marker when space is insufficient.
- Prefer shifting the window alone. Shorten the pane and adjust inner scroll only if necessary. Keep positions stable on ordinary samples and repeated retry without further clipping. Preserve the original reader and its scroll on an uninterrupted cancellation.
- Do not follow a pair deliberately scrolled away, a retired marker, selected text, ordinary text, an open from a different control or later focus elsewhere. Do not undo the user's subsequent scroll. Preserve drafts, error text, content, progress, terminal focus, keyboard retry and request sequence.

## Test Cases

First, middle, late and final byte, different wrapping at 959 and 960 px, taller controls, a failure that alone causes clipping, progress between transitions, selection, scrolled content, focus transfer, detachment and cancellation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs164-nav-4
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs164-recovery-4
git diff --check
```

Compare the prior and updated Windows executable on the small Logback line-break fixture with a real picker. In an isolated WebView2 gate replacement responses and check geometry, hit testing, focus, scrolling and the command sequence through a failed cancellation, retry and return. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed commands passed. The three positive cases reproduced the failure on FS-163. All 320 frontend tests, 62 portable navigation tests, 148 Windows navigation checks and 8 recovery checks across four profiles passed. The eleven focused cases also passed in a separate StrictMode rendering of the test harness. The first attempt restored too soon during development effect replay. Tying restoration to the existing app operation fixed that. The tests also caught fractional pixel rounding and an insufficient-height case where moving the readout would hide the marker.

Open the 7,204-byte Logback line-break fixture and its first pattern. Test ordinary text and bytes 0, 4015, 7094 and 7203 at 660×520, 691×650, 959×520, 960×520 and 1280×768. Use Ctrl+O from the reader. Simulate replacement replies with the navigation driver's controlReplacement, sample at 40% and 80%, reject cancellation, sample at 100%, retry cancellation and finish without a new file. Repeat at 660×520, 691×520, 960×520 and 1280×768 using byte 70 and the last byte of selection [7194, 7204) with and without the rejected draft 00. Repeat both selection cases with the last three bytes replaced by U+754C to force wrapping on compact screens.

Across 40 marked comparisons, FS-163 obscured 22 readouts during scanning and 27 after cancellation failed. The updated build obscured none. All 40 kept the outlined marker, exact page, readout details, draft and focus behavior. Each returned to the initial geometry and scroll position. Ordinary samples left positions unchanged. The five text controls matched the baseline. A separate six-cycle check at both compact widths caught a one-pixel native focus scroll on the first return. Suppressing that scroll after a successful restoration kept all six cycles identical within each width.

Another 18 controls at 660×520 and 960×520 covered scrolling, native selection, a different origin, focus transfer and user movement during cancellation. Checked the pane height on return, no extra source requests, fixture hashes, exclusive reopening and the executable hash. Local probes and reports stay under the ignored target directory. These small fixtures do not measure huge-file throughput.

Initial review blocked on returning focus after an upward scroll. At 660×520 and 960×520 scroll 200 px up during scanning or 400 px up while cancellation is pending. Native focus undid the move in all four cases. A focused regression reproduced the issue. Focus now preserves the viewport for the same tracked pair even if the user scrolled. All four reruns kept the chosen window position, restored the 330 px pane and returned focus to the source. Six further checks switching to text, changing address or returning to the same address during scanning matched the original reader behavior. Repeated all checks on the revised build.

## Expected Files

Desktop investigation, shell, progress feedback, focused tests and this task.

## Risks

Moving an otherwise readable byte, scroll anchoring, a stale origin, clipping a final row, following a user who has moved on and leaving a shortened pane after cancellation.

## Open Questions

None.

## Review Focus

Visibility and ownership at both boundaries, layout restoration, focus, minimal correction, no polling work and real short-window evidence.

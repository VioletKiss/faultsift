# FS-160: Keep byte jumps usable after selecting text

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Start keyboard navigation immediately after following a byte inspection action from selected text.

## Context

On FS-159, dragging across annotated text and following a direction or encoding notice can leave an unrelated hex selection. The correct byte is visible but arrows or Escape then operate on stale content. Treating those keys as unconditional navigation would interfere with copying live selections. Clearing every jump would also disturb navigation within one view. Use the actual transition between rendered formats as the boundary.

## In Scope

Unify selection retirement on display changes, covering direct byte jumps, field preview and page notice actions, including the existing first-invalid action without an address marker. Preserve explicit selected-text inspection and return to text.

## Out of Scope

Clearing selections on same-format actions, changing copy or browser editing, new shortcuts, new jumps or markers, changing parsing, paging, IPC, file access, permissions or dependencies.

## Dependencies

FS-080 keyboard stepping, FS-090 and FS-091 notice actions, FS-101 and FS-109 selection mapping, FS-111 Escape, FS-142 and FS-147 preview targets and FS-159 selection ownership.

## Technical Constraints

Use only the current pane and its single native range before moving focus or replacing text. Resolve explicit text selection coordinates before cleanup. Retain no DOM range or extra evidence page. No added scans, commands, selection observers, per-byte markup or delayed focus.

## Acceptance Criteria

- Following a byte jump from text with a selection inside the source activates its own address without creating a selection range. Preserve the exact hex page and source focus. Immediate keyboard steps work at the confirmed address.
- The first invalid byte action reveals the existing invalid marker without creating a confirmed address. Escape can immediately return to the selected pattern.
- Preserve the clicked destination on a new request, including from Last to First. Keep original request counts, focus ownership, retry and supersession.
- Preserve the native selection guard before switching and during same-mode actions. Do not clear outside, mixed or collapsed ranges. Preserve exact selection jumps by button and Ctrl+Enter and the FS-159 reverse transition.

## Test Cases

Forward and backward drags across logger and message, first and subsequent invalid sequences, direction controls, preview bytes, an unmarked first-invalid reveal, explicit text selection, repeated same-mode action, cross-panel and external ranges, switching samples and retry.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs160-nav-1
git diff --check
```

Compare FS-159 and the updated packaged Windows app at compact and wide sizes. Use real pointer drags, keyboard and pointer activation and a small generated log. Check target, focus, next key, source text, selection and command counts. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

- Three regression checks exposed missing cleanup before the change. All eight focused cases passed afterwards. All listed commands passed, including 304 frontend tests, 60 portable driver tests, both builds and 144 Windows navigation checks.
- In the FS-158 Logback fixture insert ff e2 80 8e before the first CRLF and trim four trailing bytes. At 660×520 and 1280×768, select text [43, 56) across the logger and message in either direction by dragging, or leave no selection. Click or press Enter on the first and next direction buttons, the first and next invalid actions and both message preview jumps.
- On FS-159 the 48 drags left unrelated hex selections. Right failed to step in 40 cases and Escape failed to return from the unmarked first invalid byte in eight. The updated build passed all 72 cases, including the 24 unselected controls. The same build passed all 36 drag and 80 range cases for the opposite transition from FS-159. Compared initial states, checked exact pages, confirmed zero additional commands and verified the original file hashes and exclusive access after exit.

## Expected Files

Desktop investigation reader, focused tests and this task.

## Risks

Dropping the selected coordinates too early, retiring unrelated selections, jumping to the selection instead of the warning, an accidental new read or a late response reclaiming focus.

## Open Questions

None.

## Review Focus

Coverage of each format-changing path, precise selection ownership and order of operations, selection and marker independence, request identity and native behavior.

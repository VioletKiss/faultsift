# FS-172: Pause an investigation from explicit close through settlement

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Prevent a released session from remaining readable and interactive while its close reply is in transit.

## Context

On FS-171 Windows, delaying delivery of a successful close left old evidence accessible. Scrolling back to Next and clicking it sent source_page for the closed ID and exposed a sessionExpired warning during the user's own close. Disabling only file actions cannot prevent that query. Discarding the reader immediately would lose evidence on a confirmed refusal. Reuse the FS-171 temporary pause without changing the close protocol.

## In Scope

Suspend the current workbench and expose keyboard-visible close feedback from an explicit close until either the first response or its existing same-ID retry settles. Apply this to ordinary, empty and expired investigations. Keep explicit release-only actions on the landing page separate.

## Out of Scope

Automatic closure, changing which commands retry, new actions, backend changes, timeouts, cancellation, reopening, extra IPC, progress cadence, dependencies, permissions and releases.

## Dependencies

ADR-0008, FS-044 terminal reads, FS-074 focus, FS-095 repeat handling, FS-167 close recovery, FS-169 and FS-170 release-only identities and FS-171 confirmation suspension.

## Technical Constraints

Use the existing keyed workbench and inert presentation. No sequential remount on a confirmed first refusal, no new requests or listeners and no change to the 200 ms sampling interval. Never infer success or freshness from a pending operation. Do not interfere with ordinary reading while scanning a replacement.

## Acceptance Criteria

- On explicit close of a document, focus a visible non-tabbable closing status outside the workbench. Hide the previous investigation from the screen and assistive navigation. Prevent keyboard and pointer access to old controls and keep file operations blocked. Maintain the pause through a single same-ID retry after a transport failure.
- Success and sessionExpired still return focus to Open. An unresolved second failure retires evidence, retaining only a manual retry action for the ID and ordinary file selection. Release-only close attempts continue to show their disabled pending control without a second status.
- On a structured initial non-expiry rejection, restore the same valid reader, selection, byte marker, scroll and draft with the existing close error. Dismissal returns to Close. No automatic retry or reread. A late terminal read cannot expose evidence or a conflicting warning while pending, nor can it revive a retired reader after failure.
- Preserve normal opening, replacement, lost-reply confirmation and cancellation behavior. Verify real closure with delayed replies in compact and wide native windows.

## Test Cases

Delayed first success, lost acknowledgement, second response held, same-ID expiry, refused close, two transport failures and manual retry, pending reads, changed file, empty investigation, held keys and pointer behavior.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs172-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs172-recovery-1
git diff --check
```

In isolated WebView2 instances use a native picker and a small Logback fixture. Delay real close replies and attempt a page action, compare the original and new builds and check the accessibility tree. Separately inject a structured first failure and unresolved delivery to check recovery. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

All listed checks passed on Windows. Three initial focused cases failed on FS-171. All 16 focused cases and the full 364 frontend and 78 portable navigation tests passed after implementation. The locked desktop executable SHA-256 was `5217f5fe0393f2a8c4476cf3370d03c577327043ef4cca798e40fb77143109b5`. The 154 native navigation checks matched the previous build with identical six fixture digests. All eight recovery checks across four profiles passed.

Use the FS-171 extended 10,004-byte Logback fixture at byte 5403 with draft 307. At 660 x 520 and 1280 x 768 close the file and hold the successful reply in the isolated WebView. On FS-171, scroll down and click Next. Both runs issued a page 1 query for ID 1 and showed sessionExpired despite successful release.

Seven runs passed on this change. In both sizes hold a successful first reply, lose that reply and hold the real same-ID expiry response instead, or simulate a structured initial refusal. The compact window also covered two failed deliveries and a fresh manual close. The focused closing status stayed visible on scroll. Old controls and content did not appear among the accessible names. Attempts to focus and activate Next, click its old position, press and repeat Enter, press Ctrl+O and Tab produced no extra command while closing. Confirmed release focused Open. A refusal kept the same source node, marker, draft and 4,616 or 2,236 pixel scroll. Dismissal focused Close and deliberate paging still worked. Two failed deliveries focused 重试关闭 with no reader. Exclusive access and byte locking after exit succeeded for all nine fixtures with matching digests. Two additional FS-171 open probes passed on this executable, covering retained and replaced content. Late terminal reads used deferred tests. All generated data remained under target. No large-file measurement.

## Expected Files

Desktop App shell, investigation view, frontend tests and this task.

## Risks

Reading a retired document, masking an active replacement, failing to restore a valid reader, losing focus on retry or acting on an unintended session.

## Open Questions

None.

## Review Focus

Phase ownership, native inertness, feedback visibility, retained reader identity, failure transitions, close command counts and correct terminal focus.

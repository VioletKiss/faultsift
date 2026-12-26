# FS-203: Keep unreliable scan samples out of the progress display

- Status: Implemented
- Owner: Codex
- Related ADRs: 0008
- Roadmap stage: Desktop investigation

## Goal

Keep the last reliable byte reading and the Cancel action usable if a best-effort scan response is malformed, contradicts the captured length or moves backwards.

## Context

FS-042 samples the sequential high-water mark from one worker against a fixed captured length. The UI ignores rejected calls but converts resolved strings to BigInt during rendering. An invalid value can throw during render. Other inconsistent replies can show percentages over 100 or move the UI back out of finalization. FS-097 acquires the basename until the first usable named sample.

## In Scope

Check scan counters before committing a sample to the progress UI. Share the existing bounded positive u64 parser, with canonical zero also valid for byte counts. Preserve the last valid counters and basename on rejected samples and continue regular sampling.

## Out of Scope

Changing the host, progress accounting or polling cadence, new diagnostics, cancel behavior, timeouts, automatic rescans, release work or performance benchmarks.

## Dependencies

Verified FS-202, FS-042 sampling, FS-097 pending filename and FS-201 positive session identity.

## Technical Constraints

Use canonical decimal strings for exact unsigned 64-bit counters, with scanned no greater than total. No parsing of unbounded integers. Keep constant space for a single request, a single poll in flight and 200 ms between each settled poll and its successor. Keep the UI responsive without relying on another poll to settle opening or cancellation.

## Acceptance Criteria

- Ignore malformed, missing, wrong-type or overflowing counters, progress over total, a changed total or a lower scanned value. Before the first valid reading, remain in preparation and keep asking for the name. Discard the name of a rejected reading.
- Accept zero bytes, unchanged counts and u64 maximum. A repeated sample may supply a missing basename. Do not replace an accepted name. Keep exact counts, existing percentage truncation and finalization at EOF.
- Keep prior evidence available during a replacement, preserve cancellation freeze and retry, ignore late replies and allow normal completion. No extra prompts or calls. Reset the accepted length and byte position for the next open.

## Test Cases

Initial, repeated and mixed bad replies, ordinary progress after rejection, counters above 2^53, zero, overshoot, regression, inconsistent totals, delayed name, finalization, replacement and cancellation.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs203-nav-1
node docs/acceptance/v0.1.0/run_recovery.cjs target/release/faultsift-desktop.exe target/fs203-recovery-1
git diff --check
```

Use an isolated Windows WebView2 with controlled progress replies on top of a real small investigation. Compare the baseline and candidate at 660 × 520. Check visible phases and exact counts, request flags, retry, cancellation and retained evidence. Require independent review and exact-commit Windows, Ubuntu and frontend CI.

## Local Evidence

Both new regression cases failed on FS-202. The final checks passed, including 448 frontend tests, 95 portable navigation tests, the Windows release build, 176 unchanged native navigation checkpoints and eight recovery checks across four profiles.

A 660 × 520 Windows probe opened a 38,543-byte fixture and positioned the reader at byte 5403. A controlled replacement on FS-202 displayed 110.0% for 11 of 10, accepted the rejected filename, went backwards and then switched totals. A separate injected non-decimal value produced a BigInt error and removed the progress controls.

On the final build both bad first readings left preparation and Cancel intact. An equal reading supplied a missing name at 6 of 10. A lower value and changed total left that reading intact. A late EOF reply during cancellation left 9 of 10 frozen. After a failed cancellation the next EOF moved to finalization, which survived a lower value. The other run accepted 0 of 0 with no percentage. Both retained the same reader and byte, then returned focus on cancellation. The four inputs retained their hashes and allowed exclusive locking after exit. Controlled responses verify UI behavior without measuring scan performance.

## Expected Files

Desktop API numeric helper, progress component, frontend regression tests and this contract.

## Risks

Treating advisory progress as publication, accepting a name from the wrong sample, skipping valid zero or equal readings, poisoning later samples, leaking counters across requests or changing the session ID rules.

## Open Questions

None.

## Review Focus

Guard before rendering, exact unsigned bounds, request lifetime, single polling chain, name acquisition and preserved cancellation.

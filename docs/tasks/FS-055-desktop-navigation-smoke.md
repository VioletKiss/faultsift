# FS-055: Reproducible small desktop navigation check

- Status: Implemented
- Owner: Codex
- Roadmap stage: Desktop investigation
- Related ADRs: 0006, 0007, 0008

## Goal

Give routine development a short, repeatable Windows check from pattern selection through active minutes to byte-exact exception evidence.

## Context

FS-049 through FS-054 used focused local synthetic fixtures. Consolidate the navigation path into a checked-in small test. WebView2 startup also exposed two distinct issues during these checks. The port file can be briefly locked, and Node's Fetch can reject an OS-assigned port before connecting. Poll readiness inside the existing timeout. If and only if the port is rejected before navigation, the new check can start a fresh isolated desktop once. Do not retry the assertions or use fixed sleeps.

## In Scope

A Windows navigation smoke driver using the existing native picker and private loopback WebView2 helper, deterministic tests of startup and failure boundaries, and a short reproduction guide. Run the portable tests in the existing frontend CI job.

## Out of Scope

Running large files or publishing new performance results, replacing release evidence, modifying product behavior or packaging, disabling network protections, changing CI requirements or adding dependencies.

## Dependencies

Use the verified FS-054 branch, existing desktop release build, Node and the existing Windows picker helper.

## Technical Constraints

Only generate known synthetic input, isolated profiles and bounded results under a fresh output directory. Never attach to an existing browser or user profile. Keep loopback-only discovery and packaged origin checks. Close only the owned socket and process, including on failure. Keep reports separate from tracked files. Existing release drivers retain their measurement protocol.

## Acceptance Criteria

- At 660 × 520 exercise keyboard navigation, exact scoped pattern counts and selected evidence through a minute change, class positioning in the first global sample from the last sample and exact text and hex selection across a page boundary.
- Use an independently constructed small fixture with repeated class text and known byte positions. A mismatch fails the run. Record the release executable hash, fixture size, bounded checkpoints and result. Refuse to reuse an output directory.
- During discovery, retry absence, incomplete writes and transient sharing failures within a deadline. Reject malformed port data. Do not mask unrelated errors, host mismatches or a failed scenario.
- On an explicitly rejected random port, stop the owned instance first and try at most one new process with a different private profile. Record this event. A failed second attempt fails the check.

## Test Cases

Both port-file locations, partial and locked files, malformed port lines and range, permanent read failure, fresh-profile retry and cleanup order, scenario failure, second failure, preexisting output, multibyte stack text and an exception class split across source pages.

## Verification

```text
node --check docs/acceptance/v0.1.0/run_desktop.cjs
node --check docs/acceptance/desktop/run_navigation.cjs
node --check docs/acceptance/desktop/navigation.cjs
node --test docs/acceptance/desktop/navigation.test.cjs
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
pnpm format:check
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
git diff --check
```

Run the [new check](../acceptance/desktop/README.md) twice with fresh output directories against the same release build. Run the four-profile recovery check once. Verify reuse refusal with the first output. Require independent review and all three exact-commit CI jobs.

## Expected Files

Desktop acceptance scripts, tests and guide, the shared WebView2 discovery helper, frontend CI step and this task.

## Risks

A startup retry that also reruns the scenario can hide regressions. Only a failure before any scenario starts may qualify. Existing Windows performance measurements must remain distinct from quick functional evidence.

## Open Questions

None.

## Review Focus

Controlled test data, bounded startup, no weakened assertions, cleanup, byte and scope checks, and deterministic CI coverage.

# FS-106: Show a distinguishing primary exception for a shared cause

- Status: Implemented
- Owner: Codex
- Related ADRs: 0005, 0006, 0008
- Roadmap stage: Desktop investigation

## Goal

Choose between otherwise similar pattern rows when several different primary exceptions wrap the same deepest cause.

## Context

The exact key includes both primary and deepest cause. FS-105 distinguishes different qualified classes, but a shared cause can still hide the difference between two primary exceptions. Opening every candidate to inspect both fields breaks the selection flow. Always showing two lines makes unrelated rows taller. Use the existing bounded previews to show an additional primary hint only where it can resolve a collision.

## In Scope

Pattern list presentation and tests. Compare the current page's logger, message and leading exception previews. Keep the deepest cause, identify the primary on the affected rows and preserve scope changes and keyboard behavior.

## Out of Scope

New IPC fields or reads, changing identity or ordering, inferring unknown exception information, analyzing stacks, searching other pages, adding dependencies or changing the reader.

## Dependencies

FS-053 and FS-054 class previews and original evidence, FS-063 keyboard navigation, FS-104 logger cues and FS-105 qualified exception hints.

## Technical Constraints

Use only the previews already returned for the current page of at most 20 rows. Keep comparison and labels bounded by the page. Recompute on new data. No global cache, extra Tab stops or automatic selection.

## Acceptance Criteria

- For matching logger, message and displayed class previews, distinguish differing known primary wrappers. Show the additional primary on a chain when the competing row has only a primary matching its cause. Identify the two roles clearly in the visible and accessible text.
- Keep the existing short labels on unrelated rows, identical preview chains and pages with no competing row. Do not expand based only on matching short names from different packages. Preserve partial markers, truncation and missing fields.
- Use enough package components to distinguish primary hints with the same short name. Keep full available previews in title attributes and original class actions. No extra source or pattern calls to derive labels.
- Keep keyboard focus and activation, selected original evidence and counts correct. A change of scope or page must discard obsolete distinctions. Fit compact layouts, retaining ellipsis for extreme labels.

## Test Cases

Two wrappers with the same basename, equal logger and message, shared cause, primary-only peer, different header, duplicate class chain, partial or absent classes, long previews, minute filtering, keyboard entry and returning to the file-wide list.

## Verification

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node --test docs/acceptance/desktop/navigation.test.cjs
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/fs106-nav-1
git diff --check
```

Use a synthetic shared-cause log in Windows WebView2. Compare old and new accessible names, visibility, keyboard navigation, selected evidence and filtered scopes at two compact sizes. Require independent review and Windows, Ubuntu and frontend CI for the exact pushed SHA.

## Local Evidence

- Both new tests failed against FS-105. The new build passed formatting, lint, type checking, 157 frontend tests, 26 portable driver tests, both builds, diff checks and the 67-check Windows navigation run.
- At 660 × 520 and 691 × 650 the same 2,119-byte Spring Boot Modern fixture reproduced two pairs of identical row names. The new executable passed 18 checks at each size. Two rows with SocketTimeoutException now distinguish api.DispatchException from db.DispatchException. The unrelated message retained a single hint. Long names kept ellipses and full titles. Filtering, restoring the file-wide list, accessibility names, keyboard focus and original class spans matched expectations.
- A local comparison exercised 60,000 generated rows in both orders. The same 24,301 rows received a primary label, with distinct labels for differing known wrappers within each set of matching previews.

## Expected Files

Desktop investigation presentation, focused tests, any necessary row styles and this task.

## Risks

Treating preview equality as evidence of group identity, revealing the wrong role, clipping a newly expanded row or retaining page-local information after a scope change.

## Open Questions

None.

## Review Focus

Preview comparison, original class identity, bounded work, keyboard and selection behavior, accessible row names and evidence accuracy.

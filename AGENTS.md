- FaultSift Agent Instructions

  ## Scope

  These instructions apply to the entire repository. More specific `AGENTS.md` files may add directory-local rules after the corresponding directories are created.

  ## Product Guardrails

  FaultSift is an open-source, local-first incident forensics tool for huge log files.

  Primary product principle:

  > Find the incident, not the keyword.

  FaultSift is not an ELK replacement, log collection platform, APM platform, cloud-first log product, generic dashboard system, or team collaboration platform.

  Preserve these invariants:

  1. Raw logs stay local by default.
  2. Never require loading an entire log file into memory.
  3. Huge-file processing must use bounded-memory algorithms.
  4. Core log analysis must work with AI completely disabled.
  5. AI consumes selected, structured incident context, never an entire raw log file.
  6. A Java stack trace is one logical event, not one event per physical line.
  7. Large result sets use range queries and virtualized or windowed rendering.
  8. Core analysis logic must not depend on Tauri or React.
  9. Do not add product requirements that are absent from `docs/PRODUCT.md`.

  ## Sources of Truth

  Before planning or changing the repository, read the smallest relevant set:

  1. the user's current request;
  2. this file and any nested `AGENTS.md` in scope for governance and execution rules;
  3. `docs/PRODUCT.md` for product intent and boundaries;
  4. `docs/ARCHITECTURE.md` for current architectural facts and constraints;
  5. relevant accepted records under `docs/adr/` for durable decisions and rationale;
  6. `docs/ROADMAP.md` for milestone, release, and sequencing facts;
  7. the current task spec under `docs/tasks/` for the scope and verification contract of one change.

  `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, and accepted ADRs are the authoritative long-term project facts. `AGENTS.md` governs agent behavior, and a task spec governs one execution; neither may silently override product or architecture facts.

  `docs/FaultSift.md` and `docs/FaultSift-Codex-Development-Workflow.md` are frozen historical references. Preserve their bodies for traceability, but do not treat them as current authority or keep them synchronized with the focused documents.

  When an accepted ADR changes current architecture, update `docs/ARCHITECTURE.md` in the same decision change.

  If authoritative sources still conflict:

  - stop at the decision boundary;
  - report the conflict;
  - do not silently choose a side;
  - do not rewrite an accepted ADR without approval;
  - do not infer product authority for Codex.

  ## Task Discipline

  - Work on one requested `FS-XXX` task at a time.
  - Treat a task spec as the implementation contract, not permission to expand product scope.
  - Do not implement later roadmap items while completing an earlier task.
  - Do not perform unrelated refactors unless required to complete the task safely.
  - If a task conflicts with the product, architecture, or an accepted ADR, report it before implementation.
  - Add regression tests for bug fixes where practical.
  - Do not mark acceptance criteria complete without evidence.
  - Do not create speculative abstractions or dependencies unrelated to the current task.
  - Do not begin the next FS task until the current task has completed local verification, independent review, push, and required remote CI.

  ## Architecture and Performance Discipline

  For file-processing work, consider at least the relevant cases among:

  - files larger than available RAM;
  - empty files;
  - LF and CRLF;
  - a final line without a newline;
  - invalid UTF-8;
  - an extremely long single line;
  - offset overflow;
  - files larger than 4 GiB;
  - files that grow, change, are replaced, or are truncated while open;
  - Windows and Linux behavior.

  Avoid:

  - whole-file APIs;
  - unbounded collections of raw lines;
  - repeated full scans without justification;
  - unnecessary byte-to-string conversion;
  - oversized IPC responses;
  - public APIs that leak platform-specific implementation details without a strong reason.

  Performance is product behavior.

  Performance-sensitive changes need a reproducible way to detect meaningful regressions. Do not invent absolute performance targets when none have been approved.

  ### Unsafe Rust

  Workspace code is safe Rust by default.

  `unsafe` is allowed only inside explicitly approved and audited platform FFI modules documented by the relevant scoped `AGENTS.md` and/or accepted ADR.

  Every `unsafe` block must:

  - have a clear reason;
  - document its safety invariant;
  - remain inside the smallest practical boundary.

  Do not globally lower the workspace unsafe lint.

  Do not move unsafe code into unrelated modules for convenience.

  ## Documentation Discipline

  - Put stable product facts in `docs/PRODUCT.md`.
  - Put current system structure and architectural constraints in `docs/ARCHITECTURE.md`.
  - Put sequencing, release mapping, and status in `docs/ROADMAP.md`.
  - Record important, durable technical decisions and their rationale in an ADR.
  - Put the scope and verification contract for one change in a task spec.
  - Do not duplicate entire documents across these layers.
  - Keep unresolved questions explicit.
  - Do not convert a recommendation into a decision without user approval.
  - Update architecture documentation when an accepted architectural decision changes the current system.
  - Ensure relevant Task Specs, ADRs, and scoped `AGENTS.md` files are tracked by Git.

  ## Verification and Reporting

  Run every verification command required by the active task and all checks relevant to the changed area.

  Do not assume a command exists before the repository has created it.

  For Rust changes, normally run:

  ```
  cargo fmt --check
  cargo clippy --workspace --all-targets --all-features -- -D warnings
  cargo test --workspace
  ```

  For frontend changes, normally run:

  ```
  pnpm format:check
  pnpm lint
  pnpm typecheck
  pnpm test
  pnpm build
  ```

  Also run all task-specific verification.

  When a check cannot run, state:

  - the exact command;
  - why it could not run;
  - what remains unverified.

  Never claim a check passed if it was not actually run.

  A completed FS task report should include:

  - branch name;
  - commit SHA;
  - changed files;
  - dependencies added or removed;
  - local verification results;
  - independent review verdict;
  - GitHub Actions result;
  - workflow/check URL when available;
  - remaining risks or warnings;
  - open decisions, if any.

  Never claim external CI passed unless it actually ran for the exact pushed commit.

  ## Git and CI Workflow

  Codex may create, switch, commit, and push task branches without additional approval when following this workflow.

  ### Branch Strategy

  `main` is the stable integration branch.

  Normal FS feature work must use:

  ```
  feature/<task-or-description>
  ```

  Prefer task-based names:

  ```
  feature/fs-004-windows-conditional-memory-mapping
  feature/fs-020-pattern-normalizer
  ```

  Hotfixes for defects in `main` or an active release use:

  ```
  hotfix/<task-or-description>
  ```

  Examples:

  ```
  hotfix/fs-003-snapshot-stale-regression
  hotfix/v0.1.0-windows-startup
  ```

  Release preparation uses:

  ```
  release/vX.Y.Z
  ```

  Example:

  ```
  release/v0.1.0
  ```

  Rules:

  - feature branches normally start from the latest appropriate `main`;
  - hotfix branches start from the branch that contains the defect;
  - release branches are created only for explicit release work;
  - do not add unrelated features to `hotfix/*` or `release/*`;
  - do not stack unrelated FS tasks onto an old feature branch.

  At the start of an FS task, the agent may:

  - inspect the current Git state;
  - switch to the correct base branch;
  - update the local base branch when safe;
  - create the required task branch;
  - switch to that branch.

  Do not discard, overwrite, stash, or delete unrelated working-tree changes merely to switch branches.

  If unrelated local changes prevent a safe branch operation, stop and report the conflict.

  ### Before Commit and Push

  A task may be committed and pushed after:

  1. all required local verification passes; and
  2. independent `faultsift-review` has no Blocking issues.

  A previous `BLOCKING` verdict requires fixes and re-review before push.

  `PASS_WITH_WARNINGS` is acceptable for push only when the remaining warnings are non-correctness evidence gaps that can reasonably be resolved by remote CI.

  Before committing:

  - inspect `git status`;
  - inspect the final diff;
  - exclude generated files;
  - exclude secrets and credentials;
  - exclude unrelated changes;
  - ensure Task Specs are tracked;
  - ensure relevant ADRs are tracked;
  - ensure applicable `AGENTS.md` files are tracked.

  Prefer clear Conventional Commit-style messages.

  Examples:

  ```
  feat: implement safe byte access baseline
  fix: preserve fresh snapshot after transient read failure
  chore: update CI action revisions
  docs: record file access strategy
  ```

  After committing, the agent may push the current task branch without additional approval.

  ### GitHub CI

  Repository Actions page:

  ```
  https://github.com/VioletKiss/faultsift/actions
  ```

  After pushing:

  1. obtain the exact pushed commit SHA;
  2. inspect GitHub Actions for that exact SHA;
  3. verify all required Windows and Ubuntu jobs;
  4. do not treat the task as remotely verified until required CI is green.

  Do not rely only on the latest branch run when multiple commits may exist.

  Use the exact pushed commit SHA as the correlation key.

  ### GitHub REST API

  If `gh` is unavailable, use GitHub's official public REST API.

  Repository:

  ```
  VioletKiss/faultsift
  ```

  Get the exact current commit SHA:

  ```
  git rev-parse HEAD
  ```

  Query workflow runs for the exact commit:

  ```
  GET https://api.github.com/repos/VioletKiss/faultsift/actions/runs?head_sha=<FULL_COMMIT_SHA>
  ```

  Inspect fields such as:

  ```
  status
  conclusion
  html_url
  head_sha
  ```

  Query check runs for the exact commit:

  ```
  GET https://api.github.com/repos/VioletKiss/faultsift/commits/<FULL_COMMIT_SHA>/check-runs
  ```

  Inspect fields such as:

  ```
  name
  status
  conclusion
  details_url
  ```

  Recommended request header:

  ```
  Accept: application/vnd.github+json
  ```

  For this public repository, read-only CI status queries may be made without authentication.

  If authenticated GitHub access is available:

  - pass credentials only through the appropriate HTTP authorization mechanism;
  - never print tokens;
  - never commit tokens;
  - never write tokens into repository files;
  - never expose tokens in logs or task reports.

  ### CI Failure Handling

  If required CI fails:

  1. inspect the failing job and logs;
  2. determine whether the failure belongs to the current task;
  3. fix it within the current task scope;
  4. rerun required local verification;
  5. commit the fix;
  6. push again;
  7. inspect CI for the new exact commit SHA.

  Do not begin the next FS task until required CI for the current task is green.

  If a failure is clearly caused by external GitHub infrastructure:

  - report it accurately;
  - do not weaken project verification;
  - do not falsely report CI as passed.

  ### Main and Release Integration

  The agent may create and push task branches automatically.

  The agent must not merge into `main` without explicit approval.

  The agent must not merge into `release/*` without explicit approval.

  The agent must not create or publish release tags without explicit approval.

  The agent must not publish a GitHub Release without explicit approval.

  Release preparation may use `release/vX.Y.Z`, but final integration and publication remain explicit user-controlled actions.

  ## Explicitly Forbidden Behavior

  The agent must not:

  - force push;
  - use `git push --force`;
  - use `git push --force-with-lease`;
  - rewrite already-pushed history without explicit approval;
  - rebase published branches without explicit approval;
  - push normal FS work directly to `main`;
  - merge into `main` without explicit approval;
  - merge into `release/*` without explicit approval;
  - delete remote branches without explicit approval;
  - delete or rewrite tags without explicit approval;
  - create or publish release tags without explicit approval;
  - publish releases without explicit approval;
  - bypass branch protection;
  - skip required independent review;
  - ignore or bypass Blocking review findings;
  - skip or ignore failed required CI;
  - weaken tests to obtain a green build;
  - lower Clippy, lint, typecheck, test, or safety standards to obtain a green build;
  - globally relax `unsafe` rules to make implementation easier;
  - use `--no-verify` to bypass repository hooks without explicit approval;
  - commit secrets, credentials, tokens, private keys, or machine-local configuration;
  - commit generated directories such as `target/`, `node_modules/`, or `dist/`;
  - commit unrelated local files;
  - discard unrelated user changes;
  - run destructive operations such as `git reset --hard` against user work without explicit approval;
  - silently stash unrelated working-tree changes;
  - silently overwrite unrelated working-tree changes;
  - silently delete unrelated working-tree changes;
  - use `git add -f` as a permanent workaround when `.gitignore` incorrectly ignores a file that should be versioned;
  - modify accepted ADR decisions silently;
  - invent new product requirements;
  - begin the next FS task before the current task has passed local verification, independent review, push, and required CI.

  If an action would violate any rule above, stop and report the conflict instead of working around it.

  ## CodeGraph Usage

  CodeGraph is an auxiliary code-intelligence index for repository exploration and impact analysis.

  It is NOT a source of truth.

  When CodeGraph results conflict with:

  - source code;
  - `docs/PRODUCT.md`;
  - `docs/ARCHITECTURE.md`;
  - accepted ADRs;
  - the active Task Spec;

  the repository source and authoritative documentation win.

  ### Initialization

  If `.codegraph/` does not exist for the current repository, the agent may initialize it once:

  ```bash
  codegraph init
  ```

  Do not run `codegraph init` at the start of every FS task.

  ### Task Usage

  For non-trivial implementation, refactoring, or review work, check CodeGraph health when practical:

  ```bash
  codegraph status
  ```

  Use CodeGraph for repository exploration and impact analysis, especially for:

  - symbol definitions;
  - callers and callees;
  - dependency relationships;
  - affected modules;
  - change impact;
  - locating relevant implementation areas.

  Prefer CodeGraph to broad manual repository searching when it can answer the structural question directly.

  CodeGraph does not replace direct source inspection for:

  - exact implementation behavior;
  - unsafe code review;
  - concurrency correctness;
  - lifecycle invariants;
  - test verification;
  - line-level correctness.

  ### Synchronization

  CodeGraph may update automatically as source files change.

  Do not run `codegraph sync` after every edit.

  Run:

  ```bash
  codegraph sync
  ```

  only when:

  - `codegraph status` reports stale or pending changes;
  - newly added or changed symbols are missing;
  - automatic synchronization is unavailable or has not caught up.

  Before relying on CodeGraph results for independent review, ensure the index is not known to be stale.

  ### Failure Handling

  CodeGraph is an auxiliary development tool and is not a build or verification dependency.

  If CodeGraph is unavailable or broken:

  - continue using normal repository and source inspection tools;
  - do not block an otherwise valid FS task solely because CodeGraph is unavailable;
  - report the limitation if it materially reduces analysis confidence.

  Do not delete `.codegraph/`, run destructive reinitialization, or repeatedly rebuild the graph merely to work around an unrelated problem.

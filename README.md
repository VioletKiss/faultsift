# FaultSift

> **Sift through logs. Find the fault.**
> **Find the incident, not the keyword.**

FaultSift is an open-source desktop app for investigating incidents in large Java logs. Follow a spike on the timeline to a failure pattern, then inspect the original bytes. Analysis runs locally without an account, a log server or an AI service.

中文简介：FaultSift 是一个面向开发者的本地优先日志故障取证工具，聚焦 GB 级日志的异常聚类、时间线定位和原始上下文还原。

[开发版键盘操作指南](docs/desktop-keyboard.md)用四行示例日志演示如何从故障分钟定位到原文字节。

## Investigate a log

The [v0.1.0 release notes](docs/releases/v0.1.0.md) describe the first desktop MVP. Windows x64 is the primary target. Ubuntu has build and test coverage. The desktop interface is in Simplified Chinese.

See [GitHub Releases](https://github.com/VioletKiss/faultsift/releases) for available downloads. The v0.1.0 Windows installers and app are **unsigned**. Compare the installer’s SHA-256 hash with the matching entry in `SHA256SUMS.txt` before installation.

1. Choose the matching log format under **日志格式**. Press **Ctrl+O** or click **打开日志** to select a local file. Use a completed log or a stable copy of an active log.
2. Select a minute on the WARN/ERROR timeline. **故障模式** shows the count in that minute alongside the count in the whole file. Use **全部时间** to clear the filter.
3. Select a pattern. **首个样本** and **末个样本** show its first and last occurrences across the file. Navigate adjacent pages or use **十六进制** to inspect arbitrary bytes.

Opening another file can be cancelled. If it fails or is cancelled, the previous investigation stays available. If the underlying file changes, choose the file again to analyze a new snapshot.

See the [Windows regression evidence](docs/acceptance/v0.1.0/regression.md) for the 4 GiB and 36 GiB fixtures, error recovery checks and measurement limitations. The project is licensed under [Apache-2.0](LICENSE).

## Development Baseline

Pinned versions are recorded in `rust-toolchain.toml`, `.node-version`, and the root `packageManager` field. Install Node.js 24.19.0 and pnpm 11.19.0, then install JavaScript dependencies with:

```text
pnpm install --frozen-lockfile
```

On Windows, run Rust and Tauri commands from an x64 Visual Studio Developer shell with the C++ Build Tools and Windows SDK installed. WebView2 is also required. On Ubuntu 22.04, install the native Tauri prerequisites listed in `.github/workflows/ci.yml`.

Repository verification commands:

```text
cargo fmt --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Launch the desktop app from the repository root.

```text
pnpm tauri dev
```

The root commands route frontend work to `apps/desktop`. Rust domain code belongs under `crates/` and must remain independent of Tauri and React.

## What the analysis covers

FaultSift reads a file in bounded windows, groups Java stack traces into logical events and aggregates repeated failures. Select Spring Boot Modern, Spring Boot Classic, Logback or Log4j2 to match the [supported header layouts](docs/tasks/FS-010-java-parser-foundation-and-header-profiles.md). Custom layouts can produce missing timestamps or few recognized patterns.

Time buckets use UTC for explicit offsets and the time as written for logs without a timezone. A pattern can include an exception logged at INFO, so its count can differ from the ERROR count. Existing groups and time buckets can keep accumulating counts at capacity. If adding a new entry would exceed a limit, analysis stops. Select a smaller log segment to continue.

## Repository Knowledge

| File | Responsibility |
|---|---|
| [Product](docs/PRODUCT.md) | Users, problems, value, scope, principles, and non-goals |
| [Architecture](docs/ARCHITECTURE.md) | Target system boundaries, data flow, and technical invariants |
| [Roadmap](docs/ROADMAP.md) | Engineering milestones, product releases, sequencing, and current status |
| [ADR guide](docs/adr/README.md) | Durable architectural decision process |

The original product design input remains under `docs/` as a frozen, non-authoritative historical reference:

- `docs/FaultSift.md`

## Engineering Workflow

The intended flow is:

```text
discuss and challenge a design
        ↓
record approved architecture / ADR
        ↓
create a focused FS-XXX task contract
        ↓
implement only that task
        ↓
run local verification
        ↓
perform an independent review
        ↓
push the reviewed branch and verify CI
```

Repository documents are long-term memory. Task specs are contracts. Automated checks provide evidence. Product and architectural trade-offs remain user decisions.

Engineering milestones and product versions are tracked separately in the [roadmap](docs/ROADMAP.md).

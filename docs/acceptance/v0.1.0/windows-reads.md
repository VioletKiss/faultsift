# FS-041 · Windows 桌面读取对照

**在这台机器上，两档日志的宿主工作集峰值和取消响应时间均下降。** 36 GiB 日志大于整机物理内存，打开中位数缩短了 47.393 秒。4 GiB 主测打开中位数增加了 6.866 秒，另做连续预读对照，见下文。两档均保留原有调查结果和取消后的原会话。

## 主测

auto 是原桌面的自动选择，scan 是本次桌面的顺序扫描策略。所有大日志快照直接观测到 auto 使用 `Mapped`，scan 使用 `Buffered`，均无回退。两者在本地合格文件上都保留限制写入和删除的只读句柄。扫描、模式复核和原文读回共用同一代快照。

| 日志 | 策略 | 打开耗时（秒，按 25%、50%、70% 轮次） | 中位数（秒） | 取消响应（毫秒，同序） | 中位数（毫秒） |
|---|---|---|---:|---|---:|
| 4 GiB | auto | 5.583 / 5.197 / 14.249 | 5.583 | 140.9 / 278.7 / 373.2 | 278.7 |
| 4 GiB | scan | 13.410 / 12.449 / 4.099 | 12.449 | 4.0 / 4.3 / 4.0 | 4.0 |
| 36 GiB | auto | 172.277 / 123.267 / 158.306 | 158.306 | 1774.7 / 2254.0 / 2842.4 | 2254.0 |
| 36 GiB | scan | 98.497 / 110.913 / 122.598 | 110.913 | 5.0 / 4.5 / 5.1 | 5.0 |

| 日志 | 策略 | 宿主工作集峰值 MiB | 宿主私有提交峰值 MiB | 进程树工作集峰值 MiB | 进程树私有提交峰值 MiB | 最低可用物理内存 MiB |
|---|---|---:|---:|---:|---:|---:|
| 4 GiB | auto | 4166.29 | 36.03 | 4591.85 | 252.11 | 10168.17 |
| 4 GiB | scan | 68.79 | 27.79 | 513.89 | 266.18 | 18333.75 |
| 36 GiB | auto | 21512.35 | 99.64 | 21832.84 | 297.65 | 4.82 |
| 36 GiB | scan | 69.47 | 27.61 | 508.90 | 244.50 | 18182.14 |

主测共 12,773 次采样，进程树读数完整。36 GiB auto 首轮打开阶段相邻采样最长间隔为 2,392 ms。4 GiB 的进程树私有提交峰值有小幅上升，主要改善体现在宿主及进程树工作集。每轮都从桌面进入真实文件选择器，未通过持有共享写句柄触发缓冲回退。

## 打开耗时与缓存

4 GiB 的 scan 前两轮均紧接 36 GiB 测试或构建，耗时在 12 秒以上，第三轮紧接同一 4 GiB 文件的 auto 测试，耗时 4.099 秒。auto 第三轮在 36 GiB 测试之后也耗时 14.249 秒。两轮取消时，文件已提前打开，分别为 scan 50% 轮的 3.893 秒、auto 70% 轮的 5.156 秒。驱动核对了这两次额外打开，改在 1.950 秒和 3.611 秒实际点击取消。额外打开计入正确性和全程内存，单列于 `missedCancelAttempts`，不计入计划打开的中位数。

为检查顺序影响，主测后依次流式计算 36、4 GiB 输入的 SHA-256，两者与生成真值一致。紧接 4 GiB 顺序读，连续执行以下四轮相同文件的测试，取消目标均为 50%，中间没有其他大文件测试。此组单列，未并入主测。

| 顺序 | 目录 | 打开（秒） | 取消响应（毫秒） | 宿主工作集峰值 MiB |
|---|---|---:|---:|---:|
| 1 | warm-4-auto-50-a | 5.442 | 277.1 | 4162.91 |
| 2 | warm-4-scan-50-a | 4.151 | 5.2 | 67.78 |
| 3 | warm-4-scan-50-b | 3.974 | 3.8 | 69.46 |
| 4 | warm-4-auto-50-b | 5.488 | 312.9 | 4163.00 |

连续预读条件下两次 scan 打开都更快。主测和补测的方向不同，不能把 4 GiB 打开耗时差异单独归因于读取策略。未测量缓存实际命中率，也未隔离冷启动。

## 正确性与原始证据

包括 2 次提前完成的打开和 4 轮补测，18 次完整打开均通过。逐桶检查第 0、1、3 分钟的 WARN、ERROR、模式事件总数和各模式计数，第 2 分钟为空。4 GiB 的三个模式全局计数为 3、2、2，36 GiB 为 147459、2、2。共核对 108 个首末样本的行号、字节范围、高亮内容和摘要，包括超过 4 GiB 的偏移，以及最后一个跨页、无末尾换行的 284 行异常。16 次有效取消均在点击前观察到宿主 CPU 增长，取消后均重新读到原小文件的 116 字节。

[Windows 测量归档](windows-reads-evidence.zip) 含两份 `oracle.json`、16 个目录各自的 `run.json`、`memory.csv`、`phases.json`。归档不含日志、可执行文件和 WebView 配置。SHA-256 如下。

| 文件 | SHA-256 |
|---|---|
| windows-reads-evidence.zip | `24ca6c25b8e26cdc6de4d70190708c1e4eb2ed8b6f661fbf61160e6f98a224fe` |
| auto.exe | `c2713ff272174462ed33ac5ef17e7901e79b7d0c26c6e6fcaf4f4dcfbabeec50` |
| scan.exe | `965614de09ebc18b742df8913d8517ac66eac88ceb19829b5bc0dd6dc47f3a7e` |

## 测量方法

在同一台 Windows 11 Home 26300 主机上使用 i5-11400、31.73 GiB 物理内存、本地 NTFS、Node 24.19.0 和 Rust 1.98.0。复用候选验收的 [4 GiB 普通日志](README.md)（4,294,980,756 字节）和 [36 GiB 重复故障日志](low-memory.md)（38,654,719,124 字节）。只在相同大小、相同内容内比较策略。两组均无写入者。

每个输出目录对应一次全新桌面进程和独立 WebView2 配置。用系统文件选择器打开小文件、大日志、小文件，再打开同一大日志并取消。基于同进程第一次完整打开耗时设置取消目标。百分比是经过时间的估计，不能表示已扫描字节比例。若大日志已就绪，驱动会先验证该次打开，恢复小文件并缩短延迟重试，另记错过的尝试。驱动在点击前检查近期宿主 CPU 增量和窗口状态，在取消后重新打开旧会话的原文页，核对内容和范围。

- 打开计时从选择器发出确认前到界面同时出现目标标题、时间桶和模式。取消计时从界面点击到忙碌提示消失。
- 目标采样间隔为 100 ms。进程峰值取各目录全程 `memory.csv` 中 `missed=0` 的最大读数，包括切回小文件和取消阶段。可用物理内存取所有采样的最小值。打开、取消等分阶段数据见 `phases.json`。采样可能错过瞬时峰值。
- 工作集包含驻留的文件映射页，私有提交单列。进程树工作集相加可能重复计算共享页。系统文件缓存也可占用进程树外的内存。
- 不清系统缓存，不额外压缩物理内存。交替顺序减轻固定先后次序的影响，仍受缓存、分页、磁盘和后台负载影响。单机每组 3 次，不据此制定跨机器的绝对性能承诺。

## 复现

在独立的 Windows 测量目录分别准备基线 `065e0590930f3d1da5c8f25c7a80b47871a9b10e`（auto）与本任务提交（scan）。两边使用仓库锁定的依赖。仅在这两份测量用源码的 `apps/desktop/src-tauri/src/document.rs` 中，将下列诊断放在 `Document::open` 创建快照之后、`let options = TimelineOptions` 之前。此探针只输出大小、实际后端和回退原因，随测量构建启用，产品不含此输出。

```rust
// FS-041 measurement probe only.
use std::io::Write;
let d = snapshot.diagnostics();
let _ = writeln!(
    std::io::stderr(),
    "FS041 {} {:?} {:?}",
    snapshot.len().get(),
    d.backend(),
    d.mapping_fallback_reason()
);
```

在两份目录分别运行以下命令。将两个可执行文件分别复制到验收目录的 `target/fs041/auto.exe` 和 `target/fs041/scan.exe`，再使用本任务的驱动。

```powershell
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
```

保留足够磁盘空间，使用新的输入和输出目录。低内存模式要求 36 GiB 样本大于主机物理内存。每轮检查 `run.json` 的 `status` 为 `passed`，大日志的 `backends` 在 auto 均为 `Mapped`、scan 均为 `Buffered`，`fallback` 均为 `None`。

```powershell
$driver = "docs/acceptance/v0.1.0"
$root = "target/fs041"
python "$driver/generate_fixture.py" "$root/input-4"
python "$driver/generate_fixture.py" "$root/input-36" --filler-mib 36864 --burst
$rounds = @(
  "4-auto-25", "36-auto-25", "4-scan-25", "36-scan-25",
  "4-scan-50", "4-auto-50", "36-scan-50", "36-auto-50",
  "4-auto-70", "4-scan-70", "36-auto-70", "36-scan-70"
)
foreach ($round in $rounds) {
  $size, $build, $percent = $round.Split("-")
  $mode = if ($size -eq "36") { "low-memory" } else { "standard" }
  node "$driver/run_desktop.cjs" "$root/$build.exe" "$root/input-$size" "$root/$round" closed-writer $mode $percent
  if ($LASTEXITCODE) { throw $round }
  python "$driver/summarize_memory.py" "$root/$round"
  if ($LASTEXITCODE) { throw $round }
}
```

补测时按 36、4 GiB 顺序读完整文件校验摘要。随后使用上述循环，替换为补测表中的目录顺序，并将参数拆分改为 `$prefix, $size, $build, $percent, $letter = $round.Split("-")`。

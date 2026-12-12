# FS-043 · 大日志打开性能对照

**36 GiB 日志上观察到小幅、方向一致的开销。** 在同一台 Windows 主机上比较 A（FS-041）和 B（FS-042），交换执行顺序后，B 的四次完整打开仍分别多用 0.689、0.441、3.946、0.882 秒。逐对耗时差的中位数为 **+0.7855 秒**，逐对百分比的中位数为 **+0.62%**。四对宿主 CPU 采样时间也均增加，差值中位数为 **+1.1325 秒**。第三对中 A 用时最短，这一对的相对差距也最大。保留该次观察。

**4 GiB 日志上没有观察到稳定的耗时回归。** 四对中后运行的一版都更快，差异随顺序反转。逐对耗时差中位数为 −32.5 毫秒，逐对百分比中位数为 −0.77%。两档数据的内容和缓存条件不同，不能仅凭文件大小解释结果。

两档的取消恢复中位数均未升高。按每版四次观测的最高值比较，两档宿主工作集峰值相差均小于 0.3 MiB。单对差距可能更大，例如 4 GiB 第三对相差 1.32 MiB。36 GiB 的耗时差值得进一步定位。建议在独立实验中先分离扫描回调与界面采样成本，再决定是否优化。每档仅四对，无法据此确定因果、跨机器影响或产品性能门槛。本次保留 FS-042 的 200 毫秒采样间隔和全部生产逻辑。

## 打开与取消

每行是同一版本四次观测的中位数。吞吐量按每次实测独立计算后取中位数。两个版本中位数相减与逐对差的中位数使用不同算法。

| 日志 GiB | 版本 | 打开秒 | MiB/s | 宿主 CPU 秒 | 取消恢复 ms |
|---:|:---:|---:|---:|---:|---:|
| 4 | A | 4.0985 | 999.42 | 3.8045 | 4.80 |
| 4 | B | 4.0925 | 1000.86 | 3.8045 | 4.40 |
| 36 | A | 125.9220 | 292.76 | 47.6100 | 5.95 |
| 36 | B | 127.2280 | 289.75 | 48.8205 | 4.70 |

每对始终用 B 减 A，正值表示 B 耗时更长。末列按版本顺序列出，与执行顺序无关。

| 日志 GiB | 轮次 | 顺序 | A 秒 | B 秒 | 时间差秒 | 相对差 | 宿主 CPU 差 ms | 取消 ms（A / B） |
|---:|---:|:---:|---:|---:|---:|---:|---:|---:|
| 4 | 1 | AB | 4.118 | 4.023 | -0.095 | -2.31% | -93 | 4.2 / 4.3 |
| 4 | 2 | BA | 4.079 | 4.095 | +0.016 | +0.39% | +47 | 3.8 / 4.2 |
| 4 | 3 | BA | 4.005 | 4.090 | +0.085 | +2.12% | +78 | 5.4 / 4.5 |
| 4 | 4 | AB | 4.184 | 4.103 | -0.081 | -1.94% | -125 | 5.5 / 5.1 |
| 36 | 1 | AB | 126.612 | 127.301 | +0.689 | +0.54% | +781 | 5.1 / 4.6 |
| 36 | 2 | BA | 126.879 | 127.320 | +0.441 | +0.35% | +1640 | 7.9 / 4.9 |
| 36 | 3 | BA | 123.209 | 127.155 | +3.946 | +3.20% | +687 | 6.2 / 4.8 |
| 36 | 4 | AB | 125.232 | 126.114 | +0.882 | +0.70% | +1484 | 5.7 / 4.6 |

16 次计划打开全部通过。逐桶核对 WARN、ERROR、模式事件和各模式计数，共检查 96 个首末样本，覆盖超过 4 GiB 的偏移和无末尾换行的跨页异常。16 次取消均首次命中，未发生提前完成或重试。每次取消后都能从原会话重新读取并校验小文件。

## 内存和采样质量

单位为 MiB。每格的两个值依次为四次全程峰值中的最大值、四次相对启动基线增量的中位数。末列是全程可用物理内存最低值。

| 日志 GiB | 版本 | 宿主工作集 | 宿主私有提交 | 进程树工作集 | 进程树私有提交 | 最低可用 |
|---:|:---:|---:|---:|---:|---:|---:|
| 4 | A | 74.51 / 44.94 | 27.80 / 22.30 | 508.95 / 109.59 | 240.45 / 76.95 | 15891.81 |
| 4 | B | 74.63 / 45.08 | 27.79 / 22.14 | 512.40 / 112.52 | 242.66 / 79.87 | 15860.09 |
| 36 | A | 73.73 / 44.59 | 27.26 / 21.94 | 503.11 / 107.97 | 226.39 / 62.46 | 15729.12 |
| 36 | B | 73.95 / 44.88 | 27.66 / 22.01 | 510.41 / 112.63 | 227.29 / 66.86 | 15952.34 |

CPU 覆盖率取打开阶段内首末采样起点的时间差除以打开耗时。点击偏差为从文件确认到实际点击的时间减去本轮目标时间。相邻采样最大间隔为单次进程采样期内的最大值。

| 日志 GiB | 总采样数 | 不完整采样数 | 最大间隔 ms | 每次打开 CPU 采样数 | 最低 CPU 覆盖率 | 点击偏差 ms |
|---:|---:|---:|---:|---:|---:|---:|
| 4 | 1146 | 0 | 122 | 36–38 | 95.78% | 3–17 |
| 36 | 14585 | 4 | 523 | 1125–1167 | 99.84% | 2–17 |

## 试验方法

- A 为 [FS-041 合并提交](https://github.com/VioletKiss/faultsift/commit/00e0532e7d0b98fd4b745e23dab52d3cde4b1a66)，B 为 [FS-042 合并提交](https://github.com/VioletKiss/faultsift/commit/a45f5db2f7bab528c2a3d24858795adb3c399d5d)。两版均从干净源码构建，无读后端诊断探针。对照覆盖从扫描器到界面的整体变化，无法拆分回调、IPC 和渲染的各自成本。
- 同一台 Windows 11 Home 26300，i5-11400，31.73 GiB 物理内存，本地 NTFS，Rust 1.98.0、Node 24.19.0、pnpm 11.19.0、Python 3.14.6。先完成两版构建和输入校验，正式测量期间不并行构建。每次使用新进程和独立 WebView2 数据目录，文件均无写入者。
- 复用 [4 GiB 普通日志](README.md) 和 [36 GiB 重复故障日志](low-memory.md)。先流式校验 36 GiB，再校验 4 GiB，大小和 SHA-256 均与生成真值一致。先连续跑完 4 GiB 的四对，再跑 36 GiB 的四对。4 GiB 经过顺序预读，36 GiB 大于整机物理内存。未清空系统缓存、锁定 CPU 频率或控制后台负载，也未测缓存命中率。
- 每档按 AB、BA、BA、AB 依次启动。每次先测约两秒启动基线，再打开小文件、大日志、小文件，最后打开同一大日志并取消。计时从系统文件选择器发送确认前，到目标标题、时间桶和模式均出现且忙碌提示消失。两版都只观察界面节点增删，不额外订阅进度更新。完整打开后的核验耗时独立于计时。
- 取消首击目标取同次完整打开耗时的 50%，四舍五入至毫秒。它表示经过时间，两版不保证处在相同字节位置。点击时确认替换请求仍在等待，随后用点击前的采样核对宿主 CPU 增量。用 WebView 的单调时钟测量点击至忙碌提示消失的耗时，再重新打开旧会话证据页，核对 116 字节的内容和范围。若文件提前就绪，另行核验并记录该次打开，缩短目标延迟后重试，最多三次尝试。首击取消耗时仅比较双方首次均命中的配对。
- 逐对耗时差为 B − A，百分比为 (B / A − 1) × 100%。分别计算各版中位数和逐对差异的中位数。吞吐量按文件字节数除以端到端打开时间计算。宿主 CPU 为打开阶段内首末采样间的进程 CPU 时间增量，未包含子进程或两端未采样时间。
- 内存采样目标间隔 100 ms。只在 `missed=0` 的完整采样中取全程峰值，单次增量为该峰值减去本次启动基线内的峰值。可用物理内存取所有采样的最小值。进程树工作集求和可能重复计算共享页，采样可能漏掉瞬时峰值。原始记录保留每阶段的样本数、缺样及 CPU 覆盖区间。

## 验收证据

[下载测量记录](open-performance-evidence.zip)。共 51 份文件，包括构建哈希、两份真值和 16 个目录中的 `run.json`、`memory.csv`、`phases.json`。不含程序、原始日志和 WebView 配置。

| 文件 | SHA-256 |
|---|---|
| A.exe | `b66a71e21a58945489b84fd8c1b541217479cfa1acfd79ef579e20b840e57244` |
| B.exe | `66897e01ee553529cf94c3b22010df7057cccc5f81b7b0460d2d5c09f16a77ea` |
| open-performance-evidence.zip | `e16b1ab1e5a6b607e972d770a73ab3168c71182cc42a333d476bfa3c83f85b97` |

在仓库根目录运行以下命令即可从归档复算，无需准备大日志。使用 Python 3.11 或更新版本。

```powershell
$driver = "docs/acceptance/v0.1.0"
$shaA = "b66a71e21a58945489b84fd8c1b541217479cfa1acfd79ef579e20b840e57244"
$shaB = "66897e01ee553529cf94c3b22010df7057cccc5f81b7b0460d2d5c09f16a77ea"
python -B "$driver/open_performance.py" "$driver/open-performance-evidence.zip" $shaA $shaB
python -B -m unittest discover -s $driver -p test_open_performance.py
```

## 复现

从同一台 Windows 主机上无改动的 A、B 检出目录分别构建，使用仓库锁定的依赖。将两份 `target/release/faultsift-desktop.exe` 分别复制到测量目录 `target/fs043/A.exe` 和 `target/fs043/B.exe`，记录 SHA-256。不要使用 FS-041 带诊断输出的对照程序。

```powershell
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
```

以下命令在含 FS-043 驱动的仓库根目录运行。要求 36 GiB 样本大于物理内存。使用空的结果目录和已准备好的两份程序。已有同内容的 RC 输入时可复用，替换下面的输入路径，跳过生成步骤。

```powershell
$driver = "docs/acceptance/v0.1.0"
$root = "target/fs043"
python "$driver/generate_fixture.py" "$root/input-4"
python "$driver/generate_fixture.py" "$root/input-36" --filler-mib 36864 --burst
foreach ($size in 36,4) {
  $inputDir = "$root/input-$size"
  Copy-Item -LiteralPath "$inputDir/oracle.json" -Destination "$root/oracle-$size.json"
  python -c "import hashlib,json,pathlib,sys; d=pathlib.Path(sys.argv[1]); h=hashlib.file_digest((d/'rc-desktop.log').open('rb'),'sha256').hexdigest(); sys.exit(0 if h==json.loads((d/'oracle.json').read_text(encoding='utf-8'))['sha256'] else 1)" $inputDir
  if ($LASTEXITCODE) { throw "Input mismatch $size" }
}
foreach ($size in 4,36) {
  $mode = if ($size -eq 4) { "standard" } else { "low-memory" }
  $pair = 0
  foreach ($order in "AB","BA","BA","AB") {
    $pair++
    foreach ($build in $order.ToCharArray()) {
      $run = "$root/$size-$pair-$build"
      node "$driver/run_desktop.cjs" "$root/$build.exe" "$root/input-$size" $run closed-writer $mode paired
      if ($LASTEXITCODE) { throw $run }
      python "$driver/summarize_memory.py" $run
      if ($LASTEXITCODE) { throw $run }
    }
  }
}
```

用本次构建的两个小写哈希作为最后两个参数，按 A、B 顺序运行 `python "$driver/open_performance.py" $root $shaA $shaB`。脚本从采样表复算各阶段并与保存的 `phases.json` 核对。每轮的目标、实际点击时间、重试、CPU 采样区间和峰值均可从汇总输出和原始记录查阅。

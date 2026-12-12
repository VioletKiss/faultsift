# v0.1.0 发布前回归验收

**Windows 桌面回归通过。** 五次大日志调查的 30 个首末样本、五次取消后的原文件回读、四种 Java 日志格式的 16 个首末样本和八个异常恢复检查点全部通过。[合并提交 CI](https://github.com/VioletKiss/faultsift/actions/runs/48974030599) 的 Windows、Ubuntu 和前端任务均成功。Ubuntu 只做了 CI 编译和测试。未验收 Ubuntu 图形交互、安装包或签名。

本轮检查 [FS-044 合并提交](https://github.com/VioletKiss/faultsift/commit/343f28dc39ef568e30088c6101996b8a4e15a02d) 上的五项 [MVP 能力](../../PRODUCT.md#first-product-mvp) 与桌面异常恢复。保留 200 毫秒进度采样。本轮不改产品代码、不调整性能阈值、不制作安装包或发布版本。

## 验收口径

- 沿用初次验收的 4 GiB 普通、4 GiB 重复故障和 36 GiB 重复故障日志及独立真值。普通和 36 GiB 样本分别以关闭写入者和预先持有空闲共享写句柄两种方式打开。4 GiB 重复故障样本只测关闭写入者。每个场景运行一次完整调查和一次取消，使用独立的 Windows 桌面进程和 WebView2 配置，按顺序执行。
- 校验日志摘要、Java 多行异常、分钟桶、模式次数和首末样本。高亮原文按页与磁盘字节及真值比对。观察可见进度，达到四分之一后请求取消，核实取消时仍在分析，随后从原会话重新读取样本。记录采样内存和耗时，单次回归不推断性能趋势。
- 在独立小文件上重现 [FS-044](../../tasks/FS-044-desktop-error-recovery.md) 的空文件、临时文件锁、替换失败、快照失效与恢复。复查 Rust、前端和 Tauri 构建以及合并提交的 Windows、Ubuntu 和前端 CI。

## 大日志结果

2026-12-12，Windows 11 Home 26300，i5-11400，物理内存 31.73 GiB，Rust 1.98.0，Node 24.19.0，pnpm 11.19.0，WebView2 158。嵌入生产前端的可执行文件 SHA-256 为 `321ac46cc763b86d72b0302a383191dddc95e6feb911845de90894803a9fa408`。

| 场景 | 打开到两面板就绪（秒） | 可见进度增长次数 | 点击取消时已扫描字节 | 点击到恢复（毫秒） |
|---|---:|---:|---:|---:|
| 4 GiB 普通，关闭 | 4.327 | 19 | 1,131,610,112 | 3.9 |
| 4 GiB 普通，共享 | 4.140 | 18 | 1,138,491,392 | 6.2 |
| 4 GiB 重复故障，关闭 | 14.794 | 69 | 1,125,777,408 | 4.5 |
| 36 GiB 重复故障，关闭 | 131.727 | 624 | 9,679,798,272 | 4.5 |
| 36 GiB 重复故障，共享 | 106.378 | 505 | 9,672,196,096 | 4.3 |

打开计时从系统选择器确认前的时间戳开始，终点为文件名、时间线和模式行出现在 DOM 中。驱动核对进度总数、单调性、百分比、取消中禁用按钮和冻结读数。取消由可见字节数触发，记录中的 `targetDelayMs` 仅为兼容字段。每次首次点击都观察到点击前的宿主 CPU 增长。恢复耗时从点击到忙碌提示消失，随后重新读出旧会话的 116 字节样本并核对坐标和 SHA-256。

每次调查核对三个非空分钟、桶内与全局模式次数、首末样本的行号和字节坐标。带有异常的 INFO 计入故障模式，00:02 保持空白。三个末样本都在 4 GiB 之后。最后一条异常跨 284 行、12,497 字节，拼接两页高亮字节后与真值匹配。全部测量结束后，用 4 MiB 块独立重读三份输入，核对文件 SHA-256、物理行数、末行无换行和 18 段指定样本。结果与[初次验收](README.md)及[低内存验收](low-memory.md)的原始真值一致。

### 全程内存采样

| 场景 | 宿主工作集峰值 MiB | 宿主私有提交峰值 MiB | 进程树工作集峰值 MiB | 进程树私有提交峰值 MiB | 完整 / 全部采样 |
|---|---:|---:|---:|---:|---:|
| 4 GiB 普通，关闭 | 73.71 | 27.32 | 500.05 | 240.66 | 141 / 141 |
| 4 GiB 普通，共享 | 73.94 | 27.32 | 499.57 | 238.95 | 136 / 136 |
| 4 GiB 重复故障，关闭 | 73.91 | 27.66 | 501.40 | 242.98 | 234 / 234 |
| 36 GiB 重复故障，关闭 | 73.24 | 26.91 | 502.95 | 226.77 | 1,591 / 1,592 |
| 36 GiB 重复故障，共享 | 73.73 | 27.25 | 529.29 | 250.02 | 1,358 / 1,358 |

各列取完整采样中的独立峰值。36 GiB 关闭场景打开期间有一次未完整读到进程树，已排除。采样目标间隔 100 毫秒，实测最大间隔 123 毫秒，可能遗漏瞬时峰值。进程树可能重复统计共享页，系统文件缓存也可能在树外。未清空缓存或控制系统负载。[36 GiB 开销定位](../../ROADMAP.md#desktop-priorities-toward-v010) 留待后续优化。

## 异常恢复和格式

在 660 × 520 的 WebView2 视口中，通过页面键盘事件触发 Ctrl+O，用系统选择器打开合成文件。八个检查点均无横向溢出。

1. 空文件显示说明，可重新选择文件。
2. 在另一进程锁定已打开文件的首字节，只有原文读取失败，时间线和已选模式仍可见。
3. 解锁并点击重试，原文与预期字节对应的文本一致。
4. 滚动到原文后尝试换成含 16,385 个不同 logger 的日志，容量提示进入视野，保留旧选择和原文。
5. 关闭提示后焦点回到打开按钮。
6. 给旧文件追加一行并刷新写入，选择时间桶后出现变更提示，旧统计和证据消失。
7. 重新选择文件可读出正确的新样本。
8. 关闭文件回到初始页。

分别选择 Spring Boot Modern、Spring Boot Classic、Logback、Log4j2。每份合成日志含 12 个物理行、CRLF、无末尾换行和线程字段中的 `FF 00`。均识别出 4 个逻辑事件、2 个模式、2 个分钟桶。Modern 的显式 +08:00 换算为 UTC，其他三种保留日志本地时间。选择第二分钟后两个模式均显示 1 / 2，逐字节核对全文件首末样本的十六进制高亮。

## 复核与复现

[验收数据](regression-evidence.zip) 的 SHA-256 为 `f23e404e340f19a88e5a969ac136add4354a2a0fdf4e79c3492368d03a39d959`。包内含五组界面读数、阶段汇总和采样 CSV，小文件检查记录与输入复核摘要。不含日志、可执行文件或 WebView2 用户目录。以下命令从仓库根目录复核归档，包含重算阶段峰值、点击前 CPU 变化和样本坐标检查。

```powershell
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
```

重新执行需 Windows、仓库工具链、前端依赖、已缓存的 Rust 依赖和超过 44 GiB 的输入空间。使用新目录，桌面应用来自上面的合并提交，验收驱动来自本记录所在版本。已有等价输入可复用。下列命令使用新生成的三份输入。

```powershell
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
$d = "docs/acceptance/v0.1.0"
$exe = "target/release/faultsift-desktop.exe"
$r = "target/rc-regression"
python "$d/generate_fixture.py" "$r/standard"
python "$d/generate_fixture.py" "$r/burst" --burst
python "$d/generate_fixture.py" "$r/large" --filler-mib 36864 --burst
node "$d/run_desktop.cjs" $exe "$r/standard" "$r/standard-closed" closed-writer standard progress
node "$d/run_desktop.cjs" $exe "$r/standard" "$r/standard-shared" idle-writer standard progress
node "$d/run_desktop.cjs" $exe "$r/burst" "$r/burst-closed" closed-writer standard progress
node "$d/run_desktop.cjs" $exe "$r/large" "$r/large-closed" closed-writer low-memory progress
node "$d/run_desktop.cjs" $exe "$r/large" "$r/large-shared" idle-writer low-memory progress
foreach ($name in "standard-closed","standard-shared","burst-closed","large-closed","large-shared") {
    python "$d/summarize_memory.py" "$r/$name"
}
node "$d/run_recovery.cjs" $exe "$r/recovery"
```

低内存模式会验证日志大于本机物理内存。比较新结果时以各自输入的 `oracle.json` 为准，归档测试只验证本次已记录的构建和测量。

# FaultSift v0.1.0 构建与验收记录

[发布说明](v0.1.0.md)覆盖首版桌面 MVP。[验收分支合并提交](https://github.com/VioletKiss/faultsift/commit/00a6293b4c973a43df63a2c5768bdac1e7e34ad6)的 [CI](https://github.com/VioletKiss/faultsift/actions/runs/48976121402) 已通过。准备分支 `release/v0.1.0` 上的[安装验收](https://github.com/VioletKiss/faultsift/actions/runs/48983264807)覆盖未签名安装包及随包许可。分发文件和校验值以 [GitHub Releases](https://github.com/VioletKiss/faultsift/releases) 为准。

## 复现候选构建

使用 [README 中的工具链](../../README.md#development-baseline)、Python 3.10 或更高版本，在 Windows x64 仓库根目录运行。Tauri 首次打包可能需要下载 NSIS 和 WiX。

```powershell
pnpm install --frozen-lockfile
python -B docs/releases/check_version.py v0.1.0
python -B docs/releases/check_notices.py
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
$env:CARGO_ENCODED_RUSTFLAGS = @(
    "--remap-path-prefix=$env:USERPROFILE=/build/user"
    "--remap-path-prefix=$((Get-Location).Path)=/src/faultsift"
) -join [char]31
pnpm tauri build --ci --bundles nsis,msi -- --locked
Get-FileHash -Algorithm SHA256 -Path target/release/bundle/nsis/*.exe,target/release/bundle/msi/*.msi
```

版本检查覆盖两个 JavaScript 包、Tauri 配置和 Cargo 工作区成员。归档测试重放[发布前回归数据](../acceptance/v0.1.0/regression.md)。本次构建使用本地打包工具缓存，在 `-- --locked` 前加 `--config` 和配置文件的绝对路径，配置内容为 `{"bundle":{"useLocalToolsDir":true}}`。

## 早期候选包的回归基线

以下 SHA-256 仅对应加入随包声明之前的本地构建，保留用于回归追溯。请勿将这组值用于新版安装包。

| 文件 | 字节数 | SHA-256 |
|---|---:|---|
| `FaultSift_0.1.0_x64-setup.exe` | 2,106,868 | `d5f370b9f319868b18daeed9de04bf5f8e85625d94f58a903884446a31eae57c` |
| `FaultSift_0.1.0_x64_en-US.msi` | 3,231,744 | `d4f008639cebb06d64c899996847978b4f7b91cfc72d501cfd97a02114ab3182` |

### 解包后的桌面验证

用 7-Zip 解开 NSIS，用 WiX dark 解开 MSI。两份 x64 主程序与同次构建的可执行文件相比，只有 Tauri 包类型标记中的三个字节不同。安装包和主程序均未签名。本次直接运行解包后的程序，未执行安装器。

使用[回归驱动和独立真值](../acceptance/v0.1.0/regression.md#复核与复现)，在同一台 31.73 GiB 内存的 Windows 11 机器上按顺序各测一次，写入者关闭。两份程序均通过四种格式和八个异常恢复检查点。四次大文件测试均核对了时间桶、模式计数及首末样本，观察到扫描进度和取消中状态，并在取消后成功回读原会话。

| 程序来源 | 样本 | 打开至面板就绪（秒） | 点击取消至界面恢复（毫秒） | 宿主工作集峰值（MiB） | 完整 / 全部采样 |
|---|---|---:|---:|---:|---:|
| MSI | 4 GiB 普通 | 12.570 | 4.5 | 73.62 | 214 / 214 |
| MSI | 36 GiB 重复故障 | 126.242 | 3.7 | 73.71 | 1534 / 1535 |
| NSIS | 4 GiB 普通 | 12.345 | 4.3 | 73.57 | 214 / 214 |
| NSIS | 36 GiB 重复故障 | 102.971 | 4.4 | 73.51 | 1321 / 1321 |

峰值只使用完整采样，可能遗漏瞬时峰值。系统缓存和负载未控制，单次结果不能用来判断两种包的性能差异或版本趋势。归档测试覆盖此前的集成构建，本表记录本次候选包实测。

## 首版分发与许可

v0.1.0 的 Windows 安装包和主程序按未签名方式准备。发布说明必须保留未签名提示和核对 SHA-256 的方法。校验清单从最终文件计算，禁止复用上面的历史数值。安装目录包含项目的 `LICENSE` 和[第三方声明](THIRD-PARTY-NOTICES.txt)。

- [索引检查](check_notices.py)将声明中的包名、版本和许可标识与 Windows x64 MSVC 桌面依赖树和前端生产依赖树比对，检查文本引用。Cargo 只计普通依赖，排除过程宏。更新依赖时需复核上游文本、内嵌来源与安装器组件，检查器不能自动判断许可义务。
- [WebView2 SDK 1.0.3650.58](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3650.58) 的 `build/native/x64/WebView2LoaderStatic.lib` 与 `webview2-com-sys 0.38.2` 所带静态库的 SHA-256 均为 `0659b741bde6348d4c4a6ec4ceb9af50e3d0048ed9cd3c8659bccbb61fde55ee`。声明包含该 SDK 的许可和通知。完整 WebView2 运行时独立安装。
- 发布材料同时准备 [option-ext 0.2.0 源码](https://static.crates.io/crates/option-ext/option-ext-0.2.0.crate)和 [WiX 3.14.1 对应源码](https://github.com/wixtoolset/wix3/tree/b40e9a32c24033e11b77baf2c91a704382f898ed)。前者校验值见 `Cargo.lock`，后者包括 MSI 使用的 UI 扩展。NSIS 预编译插件的[上游源码](https://github.com/tauri-apps/nsis-tauri-utils/tree/13d9edd27b69310e108d6fbd49f90992f8a05390)未锁定其全部传递依赖的精确版本。

## 隔离安装验收

推送 `release/v0.1.0` 分支或 `v0.1.0` 标签时，[安装验收工作流](../../.github/workflows/windows-install.yml)在两台独立的 GitHub 托管 `windows-2022` x64 机器上分别构建 NSIS 和 MSI。按完整提交号及分支或标签查看[工作流运行记录](https://github.com/VioletKiss/faultsift/actions/workflows/windows-install.yml)。只有两项都成功才算通过安装验收。分支构建不上传安装包。标签构建仅将通过验收的安装包保留为 Actions 产物七天，不上传测试日志或 WebView2 配置，不自动发布。

1. 确认没有既有 FaultSift 安装、快捷方式或安装设置。记录安装前的 WebView2 版本。
2. 静默安装到默认位置。NSIS 使用当前用户的 `%LOCALAPPDATA%\FaultSift`，MSI 使用整机的 `%ProgramFiles%\FaultSift`。检查卸载项的作用域和版本，以及桌面和开始菜单快捷方式指向的程序哈希。
3. 检查安装包和主程序的 Authenticode 状态均为 `NotSigned`，逐一比对已安装的两份许可文件与源码的 SHA-256。从安装目录启动桌面程序，用[现有驱动](../acceptance/v0.1.0/run_recovery.cjs)通过原生文件选择器打开合成日志，核对四种格式及八个恢复检查点。核对报告与安装后的程序哈希。
4. 安装成功后，即使桌面验证失败也尝试静默卸载。检查安装目录、上述快捷方式及卸载项均消失，确认共享 WebView2 仍在。摘要单独记录当前用户的 `Software\violetkiss\FaultSift` 设置键是否保留。

若安装前已有 WebView2，本次只验证运行时复用。使用独立的临时 WebView2 目录，未覆盖默认用户数据的清理、交互式安装向导、升级和跨格式切换。安装脚本限制在托管工作流运行。可用 PowerShell 7 在本地只读核对已有报告。

```powershell
./docs/releases/test_installer.ps1 -Executable $exe -Report $report
```

`$exe` 为已测主程序的路径，`$report` 为对应驱动生成的 `run.json`。同时传入 `-BundlePath $installer` 可检查两份许可文件和未签名状态。

## 正式分发核对

- 核对选定安装包、随附源码材料及第三方声明，补齐对外说明中的下载地址和校验值。
- 核对最终分发包的安装、启动、打开日志、卸载和 WebView2 依赖处理。按验收记录补测未覆盖的安装路径。
- 核对合并授权、最终提交、三个 CI 任务和版本号。标签指向已验证的提交。下载标签验收任务的两个产物，取出实际安装包，逐个比对验收记录中的 SHA-256。用这两个安装包和随附材料生成 `SHA256SUMS.txt`，每个发布文件都要与清单相符。
- 打标签和发布 GitHub Release 分别需要明确授权。

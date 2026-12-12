# FaultSift v0.1.0 发布准备

[发布说明草案](v0.1.0.md)覆盖首版桌面 MVP。[验收分支合并提交](https://github.com/VioletKiss/faultsift/commit/00a6293b4c973a43df63a2c5768bdac1e7e34ad6)的 [CI](https://github.com/VioletKiss/faultsift/actions/runs/48976121402) 已通过。准备分支为 `release/v0.1.0`，本轮仅制作本地 Windows x64 候选包，未打标签或对外发布。

## 复现候选构建

使用 [README 中的工具链](../../README.md#development-baseline)、Python 3.10 或更高版本，在 Windows x64 仓库根目录运行。Tauri 首次打包可能需要下载 NSIS 和 WiX。

```powershell
pnpm install --frozen-lockfile
python -B docs/releases/check_version.py v0.1.0
python -B -m unittest discover -s docs/acceptance/v0.1.0 -v
pnpm tauri build --ci --bundles nsis,msi -- --locked
Get-FileHash -Algorithm SHA256 -Path target/release/bundle/nsis/*.exe,target/release/bundle/msi/*.msi
```

版本检查覆盖两个 JavaScript 包、Tauri 配置和 Cargo 工作区成员。归档测试重放[发布前回归数据](../acceptance/v0.1.0/regression.md)。本次构建使用本地打包工具缓存，在 `-- --locked` 前加 `--config` 和配置文件的绝对路径，配置内容为 `{"bundle":{"useLocalToolsDir":true}}`。

## 本地候选包

以下 SHA-256 只对应 2026-12-12 生成的未签名文件。重新打包或签名后需重新计算。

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

## 发布前待确认

- 选定交付格式和签名方式，核对随包许可与第三方声明。准备好对外说明中的下载地址和校验值。
- 在隔离的 Windows x64 环境实际安装、启动、打开日志并卸载选定的安装包，验证 WebView2 依赖处理。核对安装目录和卸载后的文件。
- 获得合并授权后核对最终提交、三个 CI 任务和版本号。使用最终源码构建并复核分发文件，在签名等处理结束后生成校验清单。
- 打标签和发布 GitHub Release 分别需要明确授权。

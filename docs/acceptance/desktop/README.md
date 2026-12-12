# Windows 桌面导航快速验收

在 Windows 交互式桌面上运行，使用仓库固定的 Node 版本和已安装的开发依赖。每次提供一个尚不存在的输出目录。以下命令在仓库根目录执行。

```powershell
pnpm build
cargo build --offline --locked --release -p faultsift-desktop --features tauri/custom-protocol
node docs/acceptance/desktop/run_navigation.cjs target/release/faultsift-desktop.exe target/navigation-1
```

驱动为本次启动的程序创建独立的 WebView2 用户目录和一个不到 128 KiB 的合成日志，通过系统文件选择器打开它。日志含中文、同名干扰文本和跨两个原文段的异常类名。运行中请勿操作测试窗口。

在 660 × 520 的窗口中，驱动用回车键选择模式，核对两个分钟内的模式次数和模式种数。同一种模式在 00:03 出现两次，在 00:17 出现一次。驱动只聚焦一次“下一段”，连续按回车键翻到文件末尾，检查每次翻页后的焦点、按钮可见性和可用状态。末段再按回车键应停在原处。随后退回一段，选择“回到样本”，确认按钮保留焦点并变为不可用。

驱动还会从末个样本定位到首个样本的最深主链异常，逐段比对原文、样本选区和类名的文本及十六进制内容，并检查焦点和可见性。它依据夹具的字节布局分别核对完整样本范围、当前段范围，以及每段内样本和上下文的字节数。

成功时进程返回 0 并输出 `PASS desktop navigation`。输出目录的 `run.json` 记录构建与输入的 SHA-256、输入大小、启动次数、端口拒绝次数和各检查点。失败时查看命令行错误和已完成的检查点。不要提交生成的日志、用户目录或报告。

端口文件尚未就绪时，驱动在限定时间内轮询。只有在第一次发现桌面页面时遇到 Node 拒绝的随机端口，才会退出本次启动的实例并用新目录再启动一次。开始操作后，任何失败都会终止本次验收。

在 Windows 或 Linux 上可单独验证启动和清理逻辑。

```text
node --test docs/acceptance/desktop/navigation.test.cjs
```

CI 运行上述无界面测试。Windows 桌面检查需要本地执行。[v0.1.0 大文件验收](../v0.1.0/README.md) 单独记录了打开、内存和取消测量。

# Aevora 独立工作台：Windows 集中验收手册

**状态：云端工程审计已完成多轮可自动化的修复；不是日常使用认证，更不是正式发布。** 本轮 Linux 云电脑没有执行 Windows 安装、真实窗口交互、2 小时采样或完整原生构建。完整 MSVC 检查已确定缺少 `lib.exe` 等工具链，不能用交叉类型检查替代 Windows 运行。仍有测试失败、数据丢失或原生桌面无法恢复时，禁止宣布通过。

## 1. 先准备正确的版本

建议使用 Windows 11 虚拟机快照、备用 Windows 用户或测试机器。不要拿正在使用的日常桌面测试强制退出、服务故障、卸载或配置迁移。保留旧安装、旧工作区和备份。

云端补丁是独立提交序列。选择**累计补丁或对应的增量补丁之一**，不得重复应用，也不要覆盖未提交工作。

```powershell
git fetch origin
git status --short    # 必须是干净工作区，否则先保留现有修改
git switch -c aevora/review-cloud-2026-12-27 9381d874
git am <最新累计补丁的绝对路径>
git diff --check 9381d874..HEAD
git log --oneline 9381d874..HEAD
git rev-parse HEAD
```

若已应用此前累计补丁，只从其对应 HEAD 应用最新增量。若基线不一致或冲突，停止并审查差异，不使用强制推送、不改 main、不覆盖其他 Agent 修改。

### 方式 A：GitHub Windows CI（无需自己的电脑一直开机）

在有权限的终端正常推送**独立工作分支**。CI 的四个作业负责前端、迁移/许可/采样合成、Windows Rust 检查和测试。再在仓库 [Actions](https://github.com/novafliex/Aevora/actions) 手动选择 **Aevora clean build and installer smoke test** 工作流，并选择该分支。如需下载安装包，请显式勾选 retain_acceptance_artifact（默认为关闭）。只有勾选后、本次新构建、安装/修复/卸载及严格许可文本检查都成功才上传 **unsigned Windows acceptance** 工作流 artifact；它不是 GitHub Release，也不是签名发布。

下载 artifact 后，读取 `acceptance-manifest.json`，其 commit 必须等于 intended branch 的 HEAD，安装程序 SHA-256 必须一致：

```powershell
$manifest = Get-Content .\acceptance-manifest.json -Raw | ConvertFrom-Json
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $manifest.installer).Hash
if ($actual -ne $manifest.sha256) { throw 'Hash mismatch; do not install' }
$manifest | Format-List
```

工作流的 artifact 上传使用 [GitHub 官方 upload-artifact v7](https://github.com/actions/upload-artifact/blob/v7.0.0/action.yml) 的固定提交，保留七天。CI 成功仅表示对应自动化场景通过，不表示已验证交互、长时性能或正式可发布。

### 方式 B：Windows 本地新构建

前置：与仓库要求一致的 Windows MSVC C++ Build Tools/Windows SDK、WebView2 Runtime、Node.js 24、`rust-toolchain.toml` 中的 Rust nightly。用新检出工作区，不复用旧安装包、旧 dist 或现有 target 中的安装包。

```powershell
npm ci
npx oxlint
npm run type-check
npm test
node --test scripts/ci-policy.test.mjs scripts/migrate-profile.test.mjs scripts/license-bundle.test.mjs scripts/verify-release.test.mjs
.\fliex\sample.test.ps1
cargo check --locked
cargo test --locked --verbose
cargo clippy --locked --all-targets
.\fliex\build.ps1 -Bundle
Get-ChildItem target/release/bundle/nsis -Filter *.exe | Get-FileHash -Algorithm SHA256
```

记录实际 HEAD、安装包 SHA-256、完整构建日志、安装包路径、测试日期、Windows/WebView2 版本。任何旧格式/Clippy 遗留告警需逐条记录，不因警告批量重构。严格许可检查缺失文本为阻断项，另外完成剩余人工许可审核。

## 2. P0 · 安装、配置和桌面安全

| 编号 | 实机操作（测试环境） | 通过标准 |
|---|---|---|
| S01 | 新安装、同版本修复、升级、卸载；保留原 Seelen UI 的测试配置 | 新安装路径、com.novafliex.aevora、aevora.exe/cli/service/hook、独立任务 `\Aevora\Aevora Service` 正确。上游文件、任务、配置和数据不被改动/删除。卸载前需成功停止并恢复原生任务栏。 |
| S02 | Windows 与 Aevora 桌面多次切换，CLI 与托盘同时操作；关闭 Aevora Dock 再切换 | 最终模式正确；Windows 任务栏始终可通过 Windows 模式恢复，Dock 禁用时不隐藏原生任务栏；无重复窗口、无永久遮挡。 |
| S03 | 在 VM 中模拟服务不可用、窗口创建失败、guard detach 延迟、Explorer 重启；记录原生任务栏 auto-hide 原始状态 | 失败能回到 Windows 模式；恢复未确认时可重试，不能跳过；服务停机/卸载不会在恢复失败时继续删除。 |
| S04 | 在 Aevora 桌面下模拟主进程异常退出、服务停止、重新登录/重启；测试多屏及睡眠/唤醒 | 原生桌面/任务栏可恢复；上游实例不被杀死；用户手动变更原生任务栏状态不被旧记录覆盖。 |
| S05 | 仅用测试配置迁移旧版目录、在打开的设置页并发编辑、模拟只读配置文件或故障 | 源配置不变；目标不覆盖已有目录；失败前原有文件不丢；冲突显式提示；能恢复或回滚。用户权限重新授权，不复制 WebView 登录状态。 |
| S06 | 安装测试外部组件，验证权限允许/拒绝及撤销、卸载、快速冲突；访问自己的组件数据和越界/保留路径用例 | 默认权限拒绝敏感命令；第三方不能修改设置专用权限、跨组件访问数据、绕过 IPC 权限；已拒绝的旧弹窗不能授权。 |
| S07 | 快速切换组件、关闭应用时待保存配置、创建失败后重试、软重载或组件替换 | 退出前最新数据保存，失败不覆盖旧配置；旧组件动作不污染新实例；WebView 异常无持续重载/崩溃循环。 |
| S08 | VM 中延迟计划任务服务启动、首次直接启动失败后重试、退出时并发切换桌面；模拟 Stop 回复连接中断 | 启动成功必须等到 IPC 可用；成功重试不报旧错误；Stop 接受后不被看门狗误重启；退出后的原生任务栏可以恢复。回复仅确认已接受停止，不代表恢复完成。 |

迁移只在双方退出、目标独立配置**不存在**且已确认测试流程时执行：

```powershell
$source = Join-Path $env:APPDATA 'com.seelen.seelen-ui'
$target = Join-Path $env:APPDATA 'com.novafliex.aevora'
node scripts/migrate-profile.mjs --source "$source" --target "$target" --dry-run
# 确认 dry-run、完整备份、测试用户和空目标后，才可明确执行 --apply。
# 使用生成的 manifest 查询状态；实际新配置启动成功后才 --verify-startup。
# 验收确认后才 --accept --confirm-accept；失败则 --rollback，保留原始源目录。
```

不要为了执行迁移而删除已有 Aevora 配置。

## 3. P1 · 日常功能回归

| 编号 | 操作 | 通过标准 |
|---|---|---|
| F01 | Dock 固定/取消固定、应用启动/退出、多窗口、溢出滚动/箭头、快捷菜单 | 固定项常驻，非固定项随生命周期显示；点击激活已有窗口，不重复启动；窗口归组、运行点、滚动正确。 |
| F02 | 微信未登录/已登录/退出登录/托盘隐藏后多次点击 | 未登录进入登录；已登录打开真实聊天窗口/托盘，不重复弹登录页且不挂起。 |
| F03 | UU 远程启动、已有远程窗口、多个会话 | 点击激活符合预期的现有窗口；不会误启动另一实例。 |
| F04 | QQ 音乐播放、暂停、快进、切换抖音媒体、歌词及封面 | 媒体匹配正确，歌词跟随播放；休眠/切换后恢复；全屏隐藏规则正确。 |
| F05 | Wi-Fi、蓝牙、音量、亮度、硬件状态和权限拒绝/失败用例 | 实际硬件响应，失败有反馈，不虚假显示成功；没有永远卡住的控制中心。 |
| F06 | 添加/移除日历、便签、待办、专注、性能等可选组件，保存布局、重启、文件收集拖拽 | 现有 Classic 风格和布局保留，组件配置持久化；文件收集仅保存引用，不擅自拷贝、移动或删除文件。 |
| F07 | 多显示器 DPI 与分辨率，拔插副屏、全屏游戏、Win+Tab、Alt+Tab 快速多次按键 | Dock/组件按正确显示器布局，无错误遮挡；Win/全屏/游戏模式按预期悬停或恢复；Alt+Tab 每个已接受方向事件按顺序执行。 |
| F08 | 自定义图标替换/删除，模拟损坏文件或拒绝写入，快速切换图标编辑器 | 原图与 metadata 在失败时保留；不误删其他资产，旧加载不会覆盖新窗口，错误可见。 |
| F09 | 长时使用、睡眠唤醒、WebView 冷启动和恢复 | 无持续崩溃、死锁、异常资源增长；用户能正常进出组件。 |

## 4. 性能实测

采用 [performance.md](performance.md) 的完整进程树采样协议。固定机器、DPI、多屏、WebView2 版本、硬件加速、组件开关、壁纸、供电和应用状态。**不要同时运行两个 Aevora 构建**；采样器按独立进程名识别全部 Aevora 根进程及其后代。历史 2026-12-26 数据不是本次分支的新基线。

```powershell
.\fliex\sample.ps1 -label cold-first-60s-r1 -seconds 60 -step 1
.\fliex\sample.ps1 -label idle-5min-r1 -seconds 300 -step 5
.\fliex\sample.ps1 -label idle-30min-r1 -seconds 1800 -step 10
.\fliex\sample.ps1 -label steady-2h-r1 -seconds 7200 -step 15
.\fliex\sample.ps1 -label widgets-toggle-r1 -seconds 300 -step 5
```

至少重复三次基线和候选版本；用不同标签，分别记录冷启动首屏响应时间及组件开关/隐藏/退出时间。记录 Working Set、Private Bytes、CPU、线程、句柄、WebView2 Browser/GPU/Renderer/Utility 等。CPU/I/O 优先用 `deltaComplete=True` 的端点完整区间做比较；进程中途退出、PID 复用或未知计数的其他区间是下限。已采集的子进程即使父进程退出，只要其 PID 和创建时间不变就继续追踪，避免误判资源已释放；完全在两次采样之间启动又退出的进程仍可能漏计。空白字段代表未知，不是 0。不得为了压内存数字禁用用户需要的图像质量、媒体或硬件功能。

## 5. 验收结论模板

每项填：已验证 / 部分验证 / 未验证 / 失败；记录版本、日期、设备、操作与截图/日志，涉及个人信息时先脱敏。

- 当前：**云端静态与合成验证充分，未达到有证据支持的 Windows 日常使用认证。**
- 日常使用门槛：S01–S08 无 P0 失败；常用的 F01–F09 通过；稳定性和性能指标有真实基线对比；没有破坏之前已正常工作的功能。没有真实安装及恢复证据不能进入日常使用认证。
- 正式发布另需完整回归、许可人工复核、签名/发布策略和回滚安排。本轮不得发布 Release、不得强推、不得修改 main。

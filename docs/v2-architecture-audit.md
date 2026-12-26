# Aevora V2.0 架构审计（第一阶段）

- 日期：2026-12-23（晚间）
- 仓库：`source/` 分支 `aevora/v2.0-lightweight`，基线提交 `ab63a02`（标签 `v2.0-pre-refactor-20261223`；已推送 GitHub `novafliex/Aevora` 的 `main` / `aevora/v2.0-lightweight` / 同名标签）
- 运行环境：Release 构建（`runtime/seelen-ui.exe` 63,830,528 bytes，16:46:52 构建）；2560×1440、150% DPI；Windows 11；22 逻辑线程；31.5 GB RAM
- 说明：本报告只记录实测与源码定位；不把未执行的验证写成通过。

## 1. 当前实测基线

### 1.1 进程树与内存（空闲桌面，4 个可见组件）

采样时段：19:05–19:25；配置：Dock、状态栏、Workspaces、时钟启用；`@seelen/flyouts`、window-manager、wallpaper-manager、workspaces-viewer、task-switcher、本地音乐组件禁用；`unstableOptimizations:false`。

| PID | 进程 | 角色 | WS (MB) | Private (MB) | Private WS (MB) | 线程 | 句柄 |
|---:|---|---|---:|---:|---:|---:|---:|
| 27324 | `seelen-ui.exe` | 主进程 (Tauri/Rust) | 217.9 | 177.6 | 144.1 | 120 | 1129 |
| 26676 | `msedgewebview2.exe` | browser | 131.2 | 40.5 | 27.6 | 49 | 1524 |
| 20748 | `msedgewebview2.exe` | gpu-process | 126.9 | 149.2 | 71.5 | 43 | 547 |
| 28552 | `msedgewebview2.exe` | renderer (client 6) | 182.7 | 131.3 | 115.9 | 29 | 358 |
| 26204 | `msedgewebview2.exe` | renderer (client 5) | 97.2 | 52.2 | 36.9 | 34 | 358 |
| 23812 | `msedgewebview2.exe` | renderer (client 7) | 91.9 | 29.2 | 16.1 | 30 | 344 |
| 28624 | `msedgewebview2.exe` | renderer (client 8) | 71.1 | 35.8 | 19.9 | 28 | 330 |
| 21572 | `msedgewebview2.exe` | utility | 38.3 | 11.7 | 6.4 | 20 | 377 |
| 30680 | `msedgewebview2.exe` | utility | 21.5 | 7.9 | 3.1 | 10 | 198 |
| 15972 | `msedgewebview2.exe` | crashpad-handler | 12.4 | 3.0 | 1.3 | 8 | 197 |
| 16268 | `slu-service.exe` | 服务 | 14.8 | 3.6 | 1.9 | 29 | 206 |
| **合计** | 11 进程 | 4 renderer | **1005.9** | **642.0** | **444.7** | **400** | **5568** |

复测快照（恢复普通模式后）：WS 1019.3 MB / Private 618.5 MB / 4 renderer / 11 进程（随音乐、鼠标活动等有 ±20–40 MB 波动）。

- 进程角色：1 host + 1 browser + 1 gpu + 2 utility + 1 crashpad + **4 renderer** = 4 个 WebView 组件各 1 个 renderer。
- 隐藏的懒加载窗口 `工具提示`、`上下文菜单` 仍存在隐藏的 Tauri 窗口句柄，但退出可见状态后不常驻 renderer。
- 全部 `msedgewebview2.exe` 共用用户数据目录 `%LOCALAPPDATA%\com.seelen.seelen-ui\gpu\EBWebView`（`WebviewArgs::data_directory()`：`gpu` / `no-gpu` 两类），但它只是同一个 WebView2 Environment profile，不会自动合并 renderer。

### 1.2 CPU / GPU（空闲 20 秒采样）

| 进程 | CPU 时间 / 20s | 折合单核 |
|---|---:|---:|
| `seelen-ui.exe` | 906.2 ms | 4.53% |
| renderer 28552 | 750.0 ms | 3.75% |
| browser 26676 | 375.0 ms | 1.88% |
| gpu-process 20748 | 312.5 ms | 1.56% |
| utility 21572 | 109.4 ms | 0.55% |
| renderer 26204 / 23812 | 78.1 / 62.5 ms | 0.39% / 0.31% |
| 其余 | ≈15.6 ms | ≈0.08% |
| **合计** | **2609.4 ms** | **13.05% 单核 = 0.593%（22 逻辑核）** |

- GPU Engine 计数器（36 个样本，按 PID 过滤）：最大 0%，平均 0%（空闲时无 GPU 工作）。
- 采样时 QQ 音乐在 Dock 播放（歌词/进度定时刷新），且桌面与浏览器交互；这解释了部分 CPU。严格空闲基线（暂停音乐、静置 5 分钟）尚未执行，不能把 0.593% 当作最终空闲值，但已高于 V2.0 第二阶段目标（总 CPU <0.2%）。
- 待定位：renderer 28552（≈183 MB WS）明显大于其他 renderer，需要按组件逐一归属（见 §5）。

### 1.3 构建与静态资源

- `source/dist`：`icons` 37.49 MB（全部编入 exe）、`svelte` 8.67 MB、`react` 6.35 MB、`vanilla` 0.05 MB；`runtime/static` 4.3 MB（含 `fliex/qrc2lrc.exe` 3.0 MB）。
- 当前 4 个前端 bundle：`fancy-toolbar` 1.45 MB、`weg` 0.71 MB、`developer-shortcuts`（Workspaces）≈70 KB、`fliex-clock` ≈70 KB。
- 所有 Svelte/React widget 编译进 `seelen-ui.exe`（单文件 ~63.8 MB）作为 Tauri 内嵌资源；磁盘体积不是内存占用，但 37.5 MB 图标资源在构建/加载上冗余。

## 2. WebView2 架构与生命周期（源码定位）

- 创建入口：`src/background/widgets/webview/mod.rs::WidgetWebview::create`
  - 所有 widget 都用 `tauri::WebviewWindowBuilder` 创建独立窗口 + 独立 WebView2 Controller。
  - 共用 `data_directory`（`cache/gpu` 或 `cache/no-gpu`）和固定 `additional_browser_args`（`WebviewArgs`）；`hardware_acceleration` 为 true 时启用 GPU 相关 flags。
  - 透明窗口、无边框、Desktop 类型 `always_on_bottom`、`focusable(false)`；Popup 类型 `always_on_top`。
- 生命周期：`src/background/widgets/loader.rs`
  - `lazy` widget 触发时创建、隐藏后按 `destroy` 逻辑释放；隐藏 widget 不再每 5 秒 liveness ping（`fa79512`）。
  - `track_idle_memory`：对非核心 widget（排除 weg/fancy-toolbar/flyouts/task-switcher/window-manager/wallpaper-manager）在隐藏时调用 `SetMemoryUsageTargetLevel(Low)`。
  - 当前 4 个常驻 renderer 均为“始终可见”的桌面组件；`lazy` popup 关闭后 renderer 数量回到 4。
- 为什么不是共享 renderer：`--process-per-site` 曾被移除（`ad89d91`），代码注释说明原因：崩溃域共享；设置项 `unstable_optimizations` 的文档仍写着 “Enable unstable chromium optimizations (e.g. process-per-site)”。

## 3. 关键实验：共享 WebView2 渲染进程（`--process-per-site`）

目的：验证同源多 WebView 能否合并到 1 个 renderer，量化收益。

方法（未改正式安装、未修改持久环境变量）：
1. 停止 Aevora 与计划任务实例；
2. 仅在实验进程环境中设置 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--process-per-site`，直接启动 `runtime/seelen-ui.exe`；
3. `slu desktop aevora` 进入桌面，等待 8–10 秒；
4. 记录进程树/内存并截图；随后停止实验实例，恢复计划任务启动。

实测：

| 指标 | 普通（4 renderer） | 共享（`--process-per-site`） | 变化 |
|---|---:|---:|---:|
| 进程数（含 service） | 11 | 8 | -3 |
| `msedgewebview2.exe` 数 | 9 | 6 | -3 |
| renderer 数 | 4 | **1** | **-3** |
| Working Set 合计 | 1005.9–1019.3 MB | **779.7 MB** | 约 **-226 MB** |
| Private 合计 | 618.5–642.0 MB | **476.9 MB** | 约 **-142 ~ -165 MB** |
| browser / gpu | 131.2 / 126.9 MB WS | 127.4 / 176.3 MB WS | — |
| 唯一 renderer | — | 148.3 MB WS / 71.7 MB Private | — |
| 可见组件 | Dock/状态栏/Workspaces/时钟 | 4 个均正常显示 | 截图 `backup/v3/v2-shared-renderer-test.png` |

- browser 进程命令行确认带 `--process-per-site`；renderer 只剩 1 个（`--renderer-client-id` 只有一个）。
- 结论：**共享 renderer 可行**，单此一项减少约 3/4 renderer 进程与 ~150 MB 私有内存；但存在共享崩溃域风险（一个 widget 崩溃会带走全部同 site widget），且共享事件循环/主线程的交互影响尚未做压力/弹出面板回归测试。因此在代码中保留 `unstable_optimizations` 显式开关，默认关闭，用户配置开启后进行完整回归。

## 4. 定时器、线程、事件与轮询审计（源码 + 运行）

- Rust `src/background`：`thread::spawn`/`thread::Builder` 出现 ~25 个文件（53 处匹配）；`Duration::from_secs/from_millis` 104 处匹配（含仅错误/重试用途，不等于 104 个定时器）。
- 主要线程/定时来源：
  - `main.rs::setup`：`SessionManager` 预热线程（PasswordVault 解密 ~1s）、`init_clipboard_manager`（在 `app.rs` 启动时无条件创建：WinRT 剪贴板历史监听 STA 线程 + 加密历史存储；当前产品无剪贴板 UI，属于可延迟初始化项）。
  - Windows 事件钩子：`platform/hook/windows` 全局 WinEvent 线程、`aevora_tray.rs`、`native_ui`（当前 native clock 已禁用，但相关线程/服务代码仍参与启动路径）、`widgets/weg/windows/taskbar_guard.rs` 的 taskbar guard 加载线程。
  - 系统模块：`system_info` 以 `settings.polling_interval`（当前 3 秒）轮询 CPU/内存/网络等（仅在有 scope 订阅时？见下阶段确认）；`app_previews` 后台预览捕获间隔 15 秒、`apps` 可交互窗口重验 5 秒、`media_waveform` 线程 1 秒；`wifi` 扫描仅面板可见时（本次已改：5 秒间隔、隐藏清理）。
  - `server::events::connection` 30 秒 ping；`slu-ipc` 若干服务线程；`aevora_tray` 定时等待线程。
  - 前端 `setInterval` 仅 4 处源码：`network-popup`（仅面板打开时 5s 扫描）、`fancy-toolbar/remoteData`（仅 remote_data 条目）、`media-popup` 两个（仅可见且播放时更新进度/歌词）；`weg/MediaSession.svelte` 歌词 tick 定时器在播放时运行；时钟 60 秒刷新一次（并遗留每 60 秒读取 `E:\Media\...` 壁纸做明暗分析 + 重算位置的无用逻辑，是清理候选）。
- IPC/WebView 事件：每 widget 有独立 websocket 事件通道（`get_self_token` + `/events`）；隐藏 widget 已停止 liveness ping；仍有全局鼠标移动/Tooltip 事件监听（日志曾见 `LazyRune was not initialized` 报错，来源 `fancy-toolbar` 对 `global-mouse-move` 的订阅，需修复）。
- 启动日志异常（最近一次）：`notifications::windows` WinRT 通知变更处理器注册失败（0x80070490，WARN）；启动时一次 `Windows(Error { code: HRESULT(0x800710DF), message: 设备未就绪 })`（ERROR），需在事件驱动阶段定位。

## 5. 冗余模块与依赖（候选裁剪/延迟初始化）

| 项 | 现状 | 结论/计划 |
|---|---|---|
| `@seelen/flyouts`（浮出面板） | 已通过设置禁用（重复的音量/亮度/媒体 OSD） | 保留可重新启用，不删除代码；减少 1 renderer 已实测 |
| window-manager / wallpaper-manager / workspaces-viewer / task-switcher | 设置禁用；代码仍编入 exe | 阶段“冗余依赖剥离”评估裁剪或 feature 隔离（不破坏设置兼容） |
| clipboard manager | 启动即初始化（线程 + WinRT 监听 + 历史文件） | 改为首次使用/组件启用时懒初始化（阶段 2 后做） |
| SessionManager 预热线程 | 无条件启动（~1s PasswordVault 解密） | 本地版无云同步（`fliex-local` 跳过备份），评估延迟/移除 |
| telemetry / backup sync | `fliex-local` 已提前 return（无网络请求） | 保留现状；可后续编译裁剪 |
| `qrc2lrc.exe` (3 MB) | 随 `runtime/static` 发布 | 仅在 QQ 音乐本地歌词需要；按需保留 |
| 图标资源 37.49 MB | 全部内嵌 exe | 后续按需加载/裁剪未使用图标 |

## 6. 当前瓶颈与目标差距

- 目标第一阶段：Private < 350 MB。当前 618–642 MB；共享 renderer 后 477 MB，仍需再降 ~130 MB。
- 最大单项：GPU 进程 Private 149–162 MB（`--enable-oop-rasterization`/`--enable-zero-copy`/`d3d11` 等 flags 的影响未验证）；主进程 Private 176–178 MB（120 线程/1129 句柄）；browser 进程 40 MB。
- 空闲 CPU：当前采样 13% 单核（0.59% 总量）偏高于 0.2% 目标；主要来源需按组件归因（renderer 28552 占 3.75% 单核；主进程 4.5% 单核；browser+GPU 3.4% 单核），并与音乐播放/歌词刷新、3s 系统信息轮询、鼠标事件订阅相关。
- 共享 renderer 的共享崩溃域风险需要显式开关 + 回归测试；若接受，可把 4 个核心组件的 renderer 数压到 1。

## 7. 已实施的本阶段改动（分支 `aevora/v2.0-lightweight`）

1. 建立回滚点：提交 `ab63a02` + 标签 `v2.0-pre-refactor-20261223`，并推送到 GitHub `novafliex/Aevora`（main、分支、标签）。
2. `src/background/widgets/webview/mod.rs`：将 `--process-per-site` 恢复到 `UNSTABLE_OPTIMIZATIONS`，由既有 `unstable_optimizations` 设置控制（默认关闭，可在设置 → Developer → 不稳定优化开启）；更新对应单元测试 `unstable_optimizations_share_renderer_only_when_enabled`。Release 构建进行中（`backup/v2-build-1.log`）。
3. 本审计报告。

## 8. 下一阶段顺序（按 V2.0 指令）

1. 完成共享 renderer 的 Release 构建、部署（需 UAC）、开启用户配置 `unstableOptimizations:true`，复测内存/CPU 并做功能回归（Dock、状态栏及弹出面板、Workspaces 右键/启动、时钟菜单/日历）；记录与 `--process-per-site` 共享崩溃域的取舍。
2. 主进程瘦身：clipboard/session 懒初始化、移除启动无用线程、修复启动错误/鼠标事件 LazyRune 警告。
3. GPU/browser 进程 flags 实验（不默认禁用 GPU 加速）；评估 `--in-process-gpu` 等只在节能模式下的取舍。
4. 逐组件 renderer 归属与空闲 CPU 5 分钟基线（暂停音乐）测量；歌词/进度只在 Dock 可见且播放时刷新。
5. 评估把时钟/状态栏/Workspaces 迁到共享原生渲染宿主（沿用 `source/prototypes/aevora-native-lab` 的 P0–P2 验证结果）或继续共享 WebView；任何取舍以实测为准。

## 9. 共享渲染器部署与回归结果（2026-12-23 20:12–20:30）

- 构建：`fliex/build.ps1 -SkipUi`（增量 Release，20:11:26 完成；未重建前端 dist）。
- 部署：`tools/deploy-elevated.ps1 -Wait` 返回 exit 0；`runtime/seelen-ui.exe` 已替换为 20:11 构建；`settings.json` 中 `unstableOptimizations=true`。
- 进程：8 个进程 = `seelen-ui.exe` + `slu-service.exe` + 6 个 `msedgewebview2.exe`（1 browser、1 gpu-process、2 utility、1 crashpad、**1 renderer**）；browser 命令行带 `--process-per-site`。
- 20 秒实测（`tools/v2-measure.ps1 -Seconds 20 -Label shared-renderer-deployed -IncludeGpu`，已写入 `backup/v2-metrics.csv` / `backup/v2-metrics-summary.csv`）：

| 指标 | 改动前基线 | 共享 renderer 部署后 | 变化 |
|---|---:|---:|---:|
| 进程数 | 11 | 8 | -3 |
| `msedgewebview2.exe` | 9 | 6 | -3 |
| renderer | 4 | 1 | -3 |
| Working Set | 1005.9–1019.3 MB | 777.3 MB | 约 -229 ~ -242 MB |
| Private | 618.5–642.0 MB | 463.2 MB | 约 -155 ~ -179 MB |
| Private WS | 444.7 MB | 381.7 MB | -63.0 MB |
| 线程 / 句柄 | 400 / 5568 | 458 / 4670 | 线程 +58（待查） |
| 空闲 CPU（20s，音乐播放中） | 13.05% 单核 / 0.593% 全核 | 10.24% 单核 / 0.465% 全核 | 下降但仍高于 0.2% 目标 |
| GPU Engine | 0%（0.004% 平均） | avg 0.002% / max 0.065% | ≈0 |

- 功能验证（共享 renderer 下真实点击/截图）：
  - 四个桌面组件（Dock、状态栏、Workspaces、时钟）正常显示与交互；
  - Wi‑Fi 面板打开并显示真实已连接/可用网络（截图 `backup/v3/v2-shared-wifi.png`）；
  - 控制中心打开，显示真实 Wi‑Fi/蓝牙/移动热点/HDR/深色模式开关、P41Q 亮度 20%、Realtek 输出设备与音量（截图 `backup/v3/v2-shared-qs.png`）；
  - Workspaces 右键菜单打开（截图 `backup/v3/v2-shared-current.png`）；
  - 时钟右键菜单打开，12 小时制切换写入 `clock.json`（`08:21 PM` 截图 `backup/v3/v2-shared-calendar-cli.png`）；
  - 点击时钟日期打开日历（修复后：`backup/v3/v2-shared-calendar-open.png`，日志 `Emitting pending trigger for @seelen/calendar-popup`）；
  - 弹窗关闭后 renderer 仍为 1。
- 本轮发现并记录：
  1. 时钟日期点击原先绑定在 `#date` 上，实测未触发；改为 `document` 上对 `header` 的事件委托后正常。仅更新了 AppData 用户组件（`widgets/fliex-clock/index.js`，未进入 exe）。
  2. 上下文菜单 Esc/点击外部关闭不稳定：当弹窗未获得键盘焦点或点击桌面时菜单保持打开（共享 renderer 之前也存在）；需在下一阶段统一修复 context-menu 的关闭逻辑。
  3. 新构建仍有启动告警/错误：`HRESULT 0x800710DF`（设备未就绪）、WinRT 通知处理器注册失败 0x80070490、fancy-toolbar `LazyRune was not initialized`（global-mouse-move 监听）。
  4. 20:14 与 20:31 采样中主进程线程数 253–273（基线 120），需确认是启动瞬态还是本轮构建/共享 renderer 引入；不得忽略。
  5. 后续改前端源码时必须去掉 `-SkipUi` 重新构建 UI；本轮构建只包含 Rust 变更。
- 性能目标差距：Private 463.2 MB 仍高于第一阶段 350 MB 目标（差约 113 MB）；下一步按 §8 顺序从主进程懒初始化/线程、GPU/browser 进程 flags 与空闲 CPU 来源入手。

## 10. M1 启动瘦身构建与部署结果（2026-12-23 21:39–21:42）

完整构建（UI + Rust，`fliex/build.ps1`，exit 0，21:39:47 产出 `seelen-ui.exe` 63,766,528 bytes），`tools/deploy-elevated.ps1 -Wait` 成功部署（exit 0）。

本轮代码改动：
- `src/background/app.rs` + `system_modules/clipboard/mod.rs`：移除启动时无条件 `init_clipboard_manager`；剪贴板管理器改为首次命令访问时懒初始化（不再启动即监听/加载历史）。
- `src/background/main.rs`：移除 `SessionManager` 启动预热线程（本地版无云同步，按需初始化）。
- `src/ui/svelte/fancy-toolbar/state/getters.svelte.ts`：`GlobalMouseMove` 订阅移到 lazy runes 初始化之后，修复启动 `LazyRune was not initialized` 报错。

部署后实测（`tools/v2-measure.ps1 -Seconds 20 -Label stage2-lazy-init -IncludeGpu`）：

| 指标 | 共享 renderer（M0） | M1 部署后 | 对比基线 |
|---|---:|---:|---:|
| 进程 / renderer | 8 / 1 | 8 / 1 | 11 / 4 |
| Working Set | 777.3 MB | **723.9 MB** | 1005.9–1019.3 MB |
| Private | 463.2 MB | **396.4 MB** | 618.5–642.0 MB |
| Private WS | 381.7 MB | **312.3 MB** | 444.7 MB |
| 主进程 `seelen-ui.exe` | WS 229.4 / Priv 167.6 / PrivWS 157.9 MB | **WS 133.6 / Priv 66.0 / PrivWS 58.0 MB** | WS 217.9 / Priv 177.6 |
| 线程 / 句柄 | 458 / 4670 | 317 / 4512 | 400 / 5568 |
| CPU（20s 采样） | 单核 10.24% | 单核 10.86% = 全核 0.494% | 单核 13.05%（该次含音乐/鼠标活动，需 5 分钟静置复测） |
| GPU Engine | avg 0.002% | avg 0% / max 0% | ≈0% |

进程分解（M1 实测，Private）：host 66.0、GPU 160.7、renderer 103.0、browser 40.1、utility 11.4+8.0、crashpad 3.6、service 3.6 = 396.4 MB。
- 主进程内存大幅下降（WS -96 MB / Private -102 MB）与剪贴板管理器、Session 预热线程的启动分配消失一致；剪贴板按需初始化后未做真实剪贴板调用验证，需在剪贴板组件验收时补测。
- 日志确认 `LazyRune was not initialized` 启动报错消失；`@seelen/quick-settings` 触发后正常显示（`backup/v3/v2-stage2-qs.png`），弹窗关闭后 renderer 仍为 1。
- 仍存在：`notifications` WinRT 处理器注册失败（0x80070490，Dock 为应用未读角标初始化通知管理器）与启动时一次 `HRESULT 0x800710DF`（设备未就绪，待定位）。
- **新目标差距**：新指令要求空闲整个进程树 <150 MB；当前 Private 396.4 MB，其中 WebView2 子树仍占约 327 MB Private（GPU 160.7 + renderer 103.0 + browser 40.1 + utility 19.4 + crashpad 3.6）。即使 host 降到 66 MB，**只要常驻 WebView2 存在就不可能达到 150 MB**；必须按 `docs/aevora-independent-refactor.md` 执行原生共享宿主迁移，移除常驻 WebView2 后才可能达标。
- 实验记录（临时环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`，未持久化）：`--disable-gpu-rasterization`（Private 491.1 MB）、`--enable-low-end-device-mode`（513.8 MB）、`--in-process-gpu`（501.7 MB）均比共享基线更差，不采纳；`--disable-oop-rasterization --disable-zero-copy --disable-accelerated-video-decode` 组合有效（GPU Private 160.7→139.9 MB，总计 376.9 MB）。

## 11. M2 事件驱动 / GPU 参数优化部署结果（2026-12-23 22:34–22:45）

本轮代码改动（完整 UI + Rust 构建 22:34:05 完成，`deploy-elevated.ps1` exit 0）：
- `src/background/widgets/webview/mod.rs`：`GPU_ARGS` 保留 `--enable-gpu`、`--enable-gpu-rasterization`、`--enable-native-gpu-memory-buffers`、`--use-angle=d3d11`，移除 zero-copy/oop-rasterization/视频解码加速。部署后 browser 命令行确认带 `--disable-oop-rasterization --disable-zero-copy --disable-accelerated-video-decode --process-per-site`。
- `src/background/platform/cursor/windows.rs`：无 `GlobalMouseMove` 订阅者时不再以 10 Hz 轮询 `GetCursorPos`，改为 1s 低功耗休眠。
- `src/ui/svelte/fancy-toolbar/state/hidden.svelte.ts`：仅当 policy 为 `edge` 或 `hideMode` 为 `Always` 时订阅 `GlobalMouseMove`，默认“始终显示”不订阅（同时消除了上一轮把订阅移到初始化之后仍存在的鼠标事件唤醒）。
- `src/background/system_modules/notifications/application/windows/mod.rs`：WinRT 事件不可用时的轮询回退从 1s 放宽到 5s，并在 Aevora 桌面未激活时跳过（Windows 桌面/托盘模式不轮询通知）。

部署后实测（`tools/v2-measure.ps1`）：

| 指标 | M1（21:41） | M2 部署后（22:35, 20s） | M2 后续（22:47, 30s） |
|---|---:|---:|---:|
| 进程 / renderer | 8 / 1 | 8 / 1 | 8 / 1 |
| Working Set | 723.9 MB | **666.3 MB** | 628.4 MB |
| Private | 396.4 MB | **352.5 MB** | 379.8 MB |
| Private WS | 312.3 MB | **248.7 MB** | 294.7 MB |
| 线程 / 句柄 | 317 / 4512 | 454 / 4670 | 316 / 4603 |
| CPU（全核） | 0.494%（20s） | 0.352%（20s，avg GPU 0.014%） | 0.606%（30s，桌面/音乐有活动） |

- 首次 20s 采样进程分解（Private）：host 66.4、GPU 152.3、renderer 66.9、browser 40.1、utility 19.6、crashpad 3.5、service 3.7。
- 后续 30s 采样内存回升（renderer 92.8、GPU 161.8）与期间用户/音乐/弹窗活动有关；内存随缓存与交互波动约 ±25 MB，报告需取同条件静置基线。
- 功能：`@seelen/quick-settings` 触发/关闭正常，关闭后 renderer 仍为 1；`LazyRune` 报错未再出现。
- 启动日志仍有：`notifications` WinRT 处理器注册失败（0x80070490，回退轮询）、启动后一次 `HRESULT 0x800710DF`（疑为 BluetoothState 设备枚举初始化失败，待修复为延迟重试/降级）；部署重启时另见一次 `Taskbar window did not acknowledge taskbar guard attach` 与 `Shell_NotifyIconW(NIM_ADD) failed`，需确认是否为重启瞬态。
- CPU 仍高于 0.2% 目标（0.35–0.61% 全核，随活动变化），需在无音乐、无窗口事件/鼠标输入的条件下做 5 分钟静置采样；当前仍未达到 150 MB 目标：Private 约 352–397 MB，其中 WebView2 子树仍占约 280–310 MB，下一步必须进行原生共享宿主迁移。

## 12. M3 蓝牙延迟初始化容错与复测（2026-12-23 23:30–23:40）

- 定位启动 `0x800710DF`（设备未就绪）：状态栏 Bluetooth scope 启动时初始化 `BluetoothState`，当蓝牙无线电关闭/冷启动未就绪时 `DeviceEnumerator::start_blocking()` 返回该错误；原实现把 `initialize()` 的失败永久缓存，导致蓝牙之后不可用且启动日志出现 ERROR。
- `src/background/system_modules/bluetooth/application/windows/state.rs` 改动：
  - `BluetoothState` 的 classic/LE enumerators 改为 `ArcSwapOption`，新增 `init_state: AtomicU8`（pending/running/ready）；
  - `ensure_initialized()` 可重复调用，失败后回滚为 pending；所有 enumerator 与初始设备收集成功后才写入共享状态；
  - 自订阅改为 `Once`，避免重试时重复注册事件处理器；
  - 启动失败改为单次 WARN + 后台重试线程（1/2/4/8/15/30/30/30 秒退避）；`get_all_devices()` 与 `start_scanning()` 也会按需重试；成功后 INFO。
- 构建：`fliex/build.ps1 -SkipUi`（23:19:40 完成，exit 0；UI 无改动）。UAC 提权部署本次未成功（Start-Process 提权失败），因 static 与 SHA256SUMS 未变且 runtime 目录对当前用户可写，手工备份旧 `seelen-ui.exe`（`backup/v3/seelen-ui-22-34.exe`）后替换新 exe 并重启计划任务；完整性校验通过。
- 实测日志（23:30:05）：启动主错误消失，改为 `[WARN] Bluetooth is not ready yet; initialization will be retried: ... 0x800710DF`；后因无线电仍关闭重试线程最终记录一次 WARN。测试过程中此前误将系统蓝牙关闭，已将蓝牙重新开启（快速设置显示 Bluetooth 开启，音频默认输出恢复为 `耳机 (Baseus Bowie M3s)`）。
- 复测（10 秒，阶段 4，`v2-measure.ps1`）：8 进程 / 1 renderer / 6 WebView2；**WS 612.6 MB / Private 336.1 MB / Private WS 227.7 MB**；线程 302 / 句柄 4465；CPU 140.6 ms/10s = 单核 1.41% = **全核 0.064%**（该 10 秒窗口无鼠标/弹窗活动，音乐处于切歌间隙，仅作记录，仍需 5 分钟受控静置基线）。Private 首次低于 350 MB（旧目标），但距离 150 MB 仍需原生迁移。
- 仍待处理：WinRT 通知注册警告（0x80070490，已降为 5s 轮询回退）、context-menu 点击外部/Esc 关闭、原生组件迁移、设置中心重做。

## 13. 右键菜单关闭修复与时钟定时器清理（2026-12-24 08:12–08:20）

- **右键菜单**：根因是 context-menu 弹窗可能未取得键盘焦点，且点击桌面空白不触发 GlobalFocusChanged，导致 `hideOnFocusLoss`/窗口内 Esc 监听收不到。修改 `src/ui/svelte/context-menu/app.svelte`：菜单打开期间每 50ms 通过 `GetKeyState` 检查左键(0x01)/右键(0x02)/Esc(0x1B)，左/右键新按下且光标在 `Widget.self.rect` 之外、或 Esc 按下时 `state.clear()` 关闭菜单并清理定时器（关闭后无轮询）。
  - 真实桌面验证（08:17）：右键时钟菜单打开 → 按 Esc 关闭；再次打开 → 点击桌面空白关闭（截图 `backup/v3/dec24-menu-open2.png`、`dec24-menu-esc.png`、`dec24-menu-outside.png`），renderer 保持 1。
  - 构建后又在源码加入打开后 150ms 保护并忽略触发菜单的初始按键状态（待下一次构建部署）。
- **时钟常驻定时器清理**：`fliex/desktop-widgets/fliex-clock/index.js`（与 AppData 用户组件）移除每 60 秒的 `setInterval(async()=>{await Ii(),await $t()},6e4)`；该定时器每分钟读取硬编码个人壁纸路径做明暗分析并重算窗口位置，现已移除；时钟仅按分钟更新（`Si`），启动时仍做一次 zoom/定位。
- **构建与部署**：build5 完整构建（UI+Rust）08:12:10 完成 exit 0；UAC 提权失败，手工停服务 → 备份旧 exe（`backup/v3/seelen-ui-07-19-build4.exe`）→ 替换 `runtime/seelen-ui.exe`（static/SHA256SUMS 未变，`slu.exe`/`slu-service.exe` 仅重编译时间戳变化，功能代码未变故未替换）→ 启动计划任务；完整性校验通过。
- **实测（10s，Chrome 最小化后的安静桌面）**：8 进程 / 1 renderer / 6 WebView2；**WS 601.9 MB / Private 337.7 MB / Private WS 247.4 MB**；线程 306 / 句柄 4465；CPU 234.3 ms/10s = 单核 2.35% = **全核 0.107%**。安静窗口 Private 稳定在约 336–338 MB。
- 仍未做：WinRT 通知注册警告（已降级 5s 轮询回退）、Aevora 设置中心重做、原生共享宿主迁移。

## 14. 懒加载面板及时释放与快速设置/网络弹窗验证（2026-12-24 08:35–09:20）

- 发现问题：`libs/core` 对所有 `lazy` 弹窗统一用 30 秒 debounce 才关闭窗口；关闭控制中心/网络等大面板后 DOM 与 WebView 仍驻留 30 秒，频繁使用会在共享 renderer 内累积内存（前一晚 8 小时运行 Private 从 336 MB 涨到约 402 MB 的可能原因之一）。
- 改动：
  - `libs/core/src/state/widget/abstractions/4_visibility.ts`：移除全局 30s debounce，改为每个 widget 实例的 `_closeTimer`（`show()` 取消、`hide()` 按 `_closeOnHideDelayMs` 延迟 `window.close()`，仍保留“不可见才关闭”安全判断）；`interfaces.ts` 新增 `closeOnHideDelayMs`；`mod.ts::init` 读取该选项。
  - 大面板：`quick-settings`、`network-popup`、`bluetooth-popup`、`media-popup`、`calendar-popup` 使用 `closeOnHideDelayMs: 2000`；`apps-menu` 5000；`tooltip`/`weg-preview`/`context-menu` 保持默认 30s（高频悬停/右键复用，避免频繁重建 WebView）。
  - 重新生成 `libs/core` JS 并同步到 `node_modules/@seelen-ui/lib/dist` 供 UI 构建使用（`dist` 与 `node_modules` 不入库，源码以 `libs/core/src` 为准）。
  - 同步包含上一轮右键菜单打开瞬间保护 guard。
- 构建/部署：完整 UI+Rust 构建 09:14:34 完成（exit 0）；仍因 UAC 未通过，手工停服务→备份旧 exe（`backup/v3/seelen-ui-08-12-build5.exe`）→替换 `runtime/seelen-ui.exe`（static/SHA256SUMS 未变）→重启计划任务。
- 验证（真实窗口枚举 `enum_windows visible_only=False`）：
  - 触发 `@seelen/quick-settings`：窗口 `快速设置` 可见；
  - 再次触发隐藏后 0.8s：窗口仍在但已 Hidden；
  - 隐藏后 3.6s：窗口已从枚举中消失（WebView 窗口销毁，下次按需重建）；网络弹窗同样验证销毁。
  - 内存对比（4s 采样，同一进程树）：快速设置打开时 WS 730.0 / Private 458.8 / Private WS 344.0 MB；隐藏并销毁后 WS 638.6 / Private 362.7 / Private WS 266.7 MB（约释放 91 MB WS / 96 MB Private / 77 MB Private WS）。此前该内存要等 30s 才释放。
- 当次其余 10s 采样（popup 销毁后）：8 进程 / 1 renderer；WS 642.1 / Private 355.0 / Private WS 271.3 MB；线程 325 / 句柄 4599；CPU 0.483% 全核（刚交互过，非静置）。

## 15. Aevora 自有设置中心（第一阶段）部署与验证（2026-12-24 13:15–13:30）

- 按“独立设计”要求重构设置中心信息架构：侧边栏仅保留 7 个一级分类——**外观 / 桌面 / Dock / 组件 / 系统 / 性能 / 关于**；移除 Seelen 首页、账户头像、小组件逐项列表和独立 DevTools 入口（旧路由仍保留可访问，避免功能丢失）。
- 新增页面（`src/ui/react/settings/modules/aevora/`）：
  - `Appearance`：强调色 + 主题/图标包/壁纸等资源管理（复用现有资源页）；
  - `Desktop`（路由 `/aevora_components`）：Aevora 桌面组件布局与原生时钟设置；
  - `Dock`（`/dock`）：复用 `SeelenWegSettings`/`WidgetConfiguration`；
  - `Components`（`/components`）：可选桌面组件卡片列表，点击进入现有组件配置；
  - `System`（`/system`）：开机启动、语言、日期格式、每周起始日、全局快捷键（复用 `Shortcuts`）；
  - `Performance`（`/performance`）：共享 WebView 渲染进程开关、硬件加速、游戏模式暂停、系统轮询间隔、性能模式；
  - `About`（`/about`）：版本、项目链接、AGPL 许可证、上游 Seelen UI 致谢。
- 导航与标题：`components/navigation/index.tsx` 重写为 7 项；`header` 增加本地 zh/en 标题映射（未修改非英文 i18n 文件）；`router.tsx` 首页重定向到“外观”，旧页面路由保留。
- 构建与部署：完整 UI+Rust 构建 13:15:30 完成（exit 0），仍以手工方式替换 `runtime/seelen-ui.exe`（备份 `backup/v3/seelen-ui-09-14-build6.exe`；static/SHA256SUMS 未变）。
- 验证（真实打开设置窗口并逐项点击，截图 `backup/v3/dec24-settings.png`、`dec24-settings-sheet.png`）：7 个分类均正常渲染；外观显示强调色与资源卡片；桌面显示 Aevora Classic 布局与原生时钟状态；Dock 显示宽度/位置/边距/自动隐藏；组件显示壁纸管理器/窗口管理器/浮出面板/精美工具栏/任务切换器/停靠栏/桌面时钟/Aevora Workspaces/Desktop M…/FLIEX clock/FLIEX music 卡片；系统显示启动/语言/日期/快捷键；性能显示共享渲染器/硬件加速/游戏模式/轮询间隔；关于显示版本与许可证。关闭按钮关闭窗口正常。
- 资源影响：设置窗口打开时 Private 364.3 MB / WS 653.2 MB，关闭后 346.7 MB / 642.2 MB（5s 采样，差约 18 MB Private），CPU 打开时 0.014% 全核、关闭后 0.085%（刚交互）。
- 待完善：设置内容区仍是 AntD 组件样式，下一步按 Aevora 视觉语言统一细边框/圆角/间距；外观中的透明度/玻璃材质/字体/圆角自定义尚未实现；显示器/应用专属/安全/开发者等旧页面未在侧边栏露出（功能仍在，后续决定归类）；设置窗口关闭后确认其 WebView 已销毁（当前共享 renderer 下窗口已关闭）。

## 16. 设置中心视觉统一与旧页面入口（2026-12-24 15:02–15:10）

- 视觉：`settings/styles/global.css` 移除高饱和三色渐变，改为中性深/浅色玻璃基底；`SettingsBox` 改为细边框、柔和圆角、无阴影表面，标签字重 600→500；内容区间距放大；新增 `aevora.module.css` 链接/卡片样式。
- 入口：桌面页新增“显示器与壁纸 / 应用专属设置”链接；系统页新增“安全与隐私 / 开发者工具”高级入口；旧页面路由均保留。
- 日志：WinRT 通知事件不可用（0x80070490）从 WARN 改为 INFO（明确说明回退到 5s 轮询），启动日志不再出现该 WARN。
- 构建/部署：完整 UI+Rust 构建 15:02:56 完成（exit 0）；手工替换 runtime/seelen-ui.exe（备份 `backup/v3/seelen-ui-13-15-build7.exe`，static/SHA256SUMS 未变）。
- 验证：设置窗口新视觉截图 `backup/v3/dec24-settings-v2.png`、桌面页 `dec24-settings-desktop.png`、系统页 `dec24-settings-system.png`；关闭设置窗口正常；日志 15:05:05 仅 INFO 通知回退，无 WARN/ERROR。
- **新发现的问题（后续处理）**：
  1. 用户截图（`backup` 外 15:08）：普通压缩包窗口（文旅数字护照.zip）上桌面时钟/Workspaces 出现重叠显示；实测普通 Notepad 窗口 z-order 正常（desktop 组件在普通窗口下方），疑似该归档窗口为透明/分层窗口或特殊层级，后续需按具体窗口样式判断并在窗口遮挡时隐藏/降级桌面组件。
  2. 共享 renderer 下设置页多次打开后内存高水位不回落到原基线：13:17 设置开/关 364/347 MB Private；15:05 视觉版打开并浏览后关闭仍为 478.9 MB（renderer 239.1 MB Private、GPU 210.1 MB），重复加载重量级 React 设置页使共享 renderer/GPU 常驻高水位；下一步将设置窗口隔离到独立 WebView2 数据目录/进程，关闭时释放环境（开始实施）。

## 17. 四分类紧凑设置中心 + 原生壁纸/自动保存/配置导入导出（2026-12-24 16:00–18:20）

- **隔离设置 WebView 环境实验（已撤销）**：构建 9 给 `@seelen/settings` 使用独立 WebView2 数据目录（`gpu/settings`）。实测打开设置时出现 6 个额外 WebView2 进程（独立 browser/GPU/renderer/utility/crashpad），关闭窗口后这些进程**持续驻留不退出**（Tauri/wry 缓存环境/进程），总进程 8→14、Private 约 +300 MB；立即回退该改动，恢复共享环境。后续如需隔离必须在 wry/WebView2 层显式释放环境，当前不做。
- **设置中心信息架构按新规范压缩为 4 个分类**（侧边栏仅 桌面 / 组件 / Dock / 通用）：
  - 桌面（`/aevora_components`）：原生壁纸（选择本地图片、实时预览、填充方式、恢复默认）、主题开关列表、强调色、Aevora 组件布局与显示器/应用专属旧页链接；移除大型主题/壁纸/图标包入口卡片。
  - 组件（`/components`）：真实组件库列表（来自已加载 widgets，不显示未实现组件），每项含启用开关（写入 byWidget 配置）与配置入口。
  - Dock（`/dock`）：复用现有停靠栏配置。
  - 通用（`/common`）：开机启动、语言/日期格式/每周起始日、性能模式、共享渲染器/硬件加速/游戏模式暂停/轮询间隔、配置导入/导出、版本与上游链接、更多设置（快捷键/安全/显示器/应用专属/开发者）链接。
- **自动保存**：`state/mod.ts` 新增 450ms debounce effect，任何设置变化自动调用 `saveSettings()` 写回；顶部只保留“关闭”（及需要时的“重启生效”），移除取消/保存按钮。
- **原生壁纸后端**：新增 `aevora_wallpaper.rs`（`IDesktopWallpaper` COM）：`aevora_wallpaper_get/set/reset`；首次修改前把原壁纸路径+填充方式保存到 `data/aevora-wallpaper.json`，恢复默认还原并删除备份；不写注册表。填充方式支持 fill/fit/stretch/center/tile/span。首版 `GetWallpaper(NULL)` 返回空；构建 12 增加逐显示器枚举与 Transcodes 壁纸预览回退。
- **配置导出**：新增 `aevora_config.rs` 的 `aevora_settings_export(path, content)`（仅 .json、大小上限 4MB），通用页导出按钮经保存对话框写出当前 `settings.json`；导入复用现有 `LoadCustomConfigFile`。
- **视觉规范**：侧边栏 10rem、导航项 28px/0.78rem、图标 17px、选中态改为低对比背景+强调色左侧细线（不再大面积饱和蓝）；标题 1rem、顶栏 44px；`aevora.module.css` 新增紧凑列表/行/壁纸预览/链接样式；新页面保持细边框与低饱和表面。
- **构建记录**：构建 10（完整 UI+Rust）UI 成功、Rust 14 处 i32/u32 类型错误已修复；构建 11（`-SkipUi`）17:41:25 完成（error 0，exe 64,207,360 bytes）手工部署；构建 12（`-SkipUi`）含壁纸路径回退修复，正在/待部署验证。
- **已验证**：
  - 四个分类页面真实渲染（截图 `backup/v3/dec24-settings-v3.png`、`dec24-v3-sheet.png`、`dec24-common-now.png`）；壁纸/主题/强调色/组件列表/Dock/通用均正常。
  - 自动保存：桌面页切换“气泡”主题开关后 1.5 秒内 `settings.json` 的 `activeThemes` 自动变为 `['@default/theme','@local/editorial','@eythaann/bubbles']`，再切回后自动恢复为 `['@default/theme','@local/editorial']`（未点击任何保存按钮）。
- **待验证/未完成**：
  - 壁纸选择文件对话框 → 应用 → 预览 → 填充方式 → 恢复默认的真实点击验收：构建 12 已部署含路径回退（`runtime/seelen-ui.exe` 18:30:29，63,863,296 bytes；`SHA256SUMS`/static 未变），但验证时 Windows 进入默认锁屏（前台窗口 `Windows 默认锁屏界面`），无法操作文件对话框；解锁后需补测并确认预览/备份/恢复。
  - 通用页导入/导出文件对话框真实保存测试（同上，待解锁）。
  - 桌面编辑模式（桌面右键菜单：编辑桌面/添加组件/更换壁纸/设置；拖动/缩放手柄、网格吸附、边缘对齐、撤销/重做、恢复默认、退出自动保存）尚未实现。
  - 组件库扩展组件（日历、文件收集、快捷入口、音乐、系统状态、天气、待办等）仅展示已有真实组件，尚未新增未实现组件；玻璃透明度/字体/圆角外观设置尚无真实可写入的渲染变量，未放占位控件。
  - 截图中的特殊窗口重叠问题仍待按窗口样式调查。
  - 构建 11/12 手动部署时仅替换 `seelen-ui.exe`（`slu.exe`/`slu-service.exe`/`sluhk.dll` 的源码改动仅编译时间戳/hash 差异，功能代码未变，仍沿用 runtime 旧文件）；后续正式部署仍应走 `deploy.ps1`（需 UAC）。
  - 锁屏时采样（设置窗口仍在后台打开）8 进程 / 1 renderer，WS 694.1 MB / Private 398.1 MB / Private WS 298.9 MB，CPU 0.099% 全核（5s），非静置基线。

## 18. 桌面组件叠压修复与壁纸备份/恢复加固（2026-12-24 23:40）

- **截图叠压问题定位（已修复并实测）**：现象为普通压缩包窗口（资源管理器 `CabinetWClass`）被时钟/Workspaces 盖住。实测根因不是特殊窗口样式，而是 z-order 插入位置：
  - 桌面组件使用 Tauri `always_on_bottom(true)`，tao 只在窗口自身 `WM_WINDOWPOSCHANGING` 时强制 `HWND_BOTTOM`，并不持续保持在最底层。
  - 当资源管理器窗口由后台进程/不抢前台的方式创建时（如脚本 `Start-Process explorer.exe xxx.zip`，或别的程序后台打开压缩包），新窗口被插到普通窗口带底部、**低于**桌面组件，于是组件显示在压缩包窗口之上。激活该窗口后（标题栏获得焦点）它回到组件上方，所以普通记事本点击测试看起来“正常”。
  - 修复：`src/background/widgets/webview/windows.rs` 新增 `start_desktop_z_order_guard()`（由 `start_z_order_guard()` 启动）：监听 `HookManager` 的 `Created / Shown / Uncloaked / Foregrounded / Unminimized` 事件（忽略自身桌面组件），按当前 z-order 顺序对可见的 Desktop 预设组件（通过 base64 label 解析组件定义）重新执行 `SetWindowPos(HWND_BOTTOM, SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE|SWP_NOOWNERZORDER)`，保持组件间相对顺序。
  - 真实复现验证（构建 13）：设置窗口在前台时后台打开新 zip 窗口（`aevora-zip-test3.zip`），z-order（索引越小越靠上）：设置 40 → zip-test2 86 → zip-test3 334 → FLIEX clock 335 → Aevora Workspaces 336，即桌面组件已位于所有普通窗口之下（修复前同场景 zip 窗口在组件之下）。截图 `backup/v3/build13-after-zip.png`、`build13-after-zip.png` 等。
- **壁纸测试中发现并修复的问题**：首次测试“恢复默认”时发现：若原壁纸文件已被其他程序（如华硕 OLED Shifter 轮换）删除/改名，旧实现只还原填充方式并静默删除备份记录，没有恢复图片，导致“恢复默认”看似成功但壁纸未还原，且备份记录丢失。
  - `src/background/aevora_wallpaper.rs` 加固：
    - 备份记录新增可选 `copy_path`，首次修改壁纸时把原图另存为 `data/aevora-wallpaper-original.<ext>` 私有副本（旧备份 JSON 无该字段也能正常反序列化）；
    - 恢复默认优先使用仍存在的原路径，否则回退到私有副本；使用副本时先移动到稳定文件 `data/aevora-wallpaper-restored.<ext>` 再设为壁纸（避免删除正在使用的壁纸源文件造成重启后壁纸丢失），随后才删除备份记录；
    - 原路径与副本都不可用时返回错误并保留备份记录，不再静默删记录；
    - 设置新壁纸时若旧备份已失效（无可用文件）会用当前壁纸重新建立备份。
  - 真实点击验证（构建 14，设置窗口真实文件对话框）：选择 `backup/v3/wallpaper-test2.png` → 写入备份（原路径+私有副本）并应用（注册表 `WallPaper` 指向测试图、`WallpaperStyle=10` 填充）；填充方式切为拉伸（注册表 `WallpaperStyle=2`，界面显示“拉伸”）；随后将备份 JSON 的原路径改为不存在以模拟原图被移走，点击“恢复默认” → 注册表恢复指向 `data/aevora-wallpaper-restored.jpg`（真实存在，3840×2160）、`WallpaperStyle=10`、备份 JSON 与私有副本清理完成、界面预览恢复且“恢复默认”按钮禁用（截图 `backup/v3/b14-wallpaper-fallback-restored.png`）。
- **华硕 OLED Shifter 干扰与原始壁纸恢复记录**：
  - 测试期间发现 `AsusOLEDShifter.exe` 会监听壁纸变化并把新壁纸采纳为轮换源；它会删除/轮换自己的 `Shift-<monitor>-*.jpg`，导致测试“恢复默认”时原路径失效。其日志中也出现把设备路径从 `SDC416E…` 切到 `HKC2441…` 的情况。测试中我们替换了其配置/缓存文件以恢复原图；当前已停止该进程，`config.ini` 指向 `%APPDATA%\com.seelen.seelen-ui\data\aevora-wallpaper-restored.jpg`，`Origin/Shift` 缓存也已写回恢复后的原图。用户下次登录/华硕服务重新拉起它时，它会继续基于恢复后的壁纸做像素轮换。
  - 用户原始壁纸已恢复：从 Windows 主题转码缓存中保留的原始 3840×2160 副本保存为 `data/aevora-original-wallpaper.jpg`（657,810 字节）并生成稳定文件 `data/aevora-wallpaper-restored.jpg`，当前桌面壁纸即该图；桌面预览与真实壁纸截图见 `backup/v3/b13-wallpaper-emergency-fixed.png`。
- **构建/部署**：
  - 构建 13：`fliex/build.ps1 -SkipUi`，22:52:40 产出 `seelen-ui.exe`（64,225,792 字节），部署方式同前（停计划任务 → 备份为 `backup/v3/seelen-ui-18-30-build12.exe` → 替换 `runtime/seelen-ui.exe` → 启动任务 → `slu.exe desktop aevora` 切换桌面；未提权，UAC 部署脚本仍未完成）。
  - 构建 14：`fliex/build.ps1 -SkipUi`，23:35:15 产出 `seelen-ui.exe`（63,925,248 字节，SHA256 `D841F16D035B51DA8632A511DC71C757C7AE7E42C42222333F4D193A60C3A12F`），已手工替换 `runtime/seelen-ui.exe`（备份 `backup/v3/seelen-ui-22-52-build13.exe`）并启动任务、切回 Aevora 桌面；`slu.exe`/`slu-service.exe`/`sluhk.dll` 仍未随部署脚本整体替换。
  - 备注：计划任务重启后应用默认以托盘模式驻留（仅 2 个进程，不创建桌面），需执行 `runtime\slu.exe desktop aevora` 才会切到 Aevora 桌面；这是既有设计，不是启动卡死。
- **仍未完成（沿用前文）**：桌面右键菜单（编辑桌面/添加组件/更换壁纸/设置）与可视化桌面编辑模式、更多真实组件库项、玻璃透明度/字体/圆角外观变量、完整 UAC 部署与其余长期内存高水位问题。

## 19. 桌面右键菜单与可视化桌面编辑模式（2026-12-25 09:50–10:40）

- **桌面右键菜单（原生 Win32 弹出菜单，无 WebView 常驻）**：
  - 新增 `src/background/aevora_desktop.rs`。在独立线程安装 `WH_MOUSE_LL` 低级鼠标钩子：仅当 `aevora_tray::is_aevora_desktop_active()` 为真且右键按下位置是桌面空白区（`WindowFromPoint` 类名为 `SHELLDLL_DefView`/`Progman`/`WorkerW`）时才吞掉右键事件；桌面图标（`SysListView32`）、窗口、组件上的右键保持原行为。tray 模式下不拦截。
  - 弹出原生命令菜单：**编辑桌面 / 添加组件… / 更换壁纸… / 设置…**；`添加组件…` 打开设置中心 `/components`，`更换壁纸…` 打开 `/aevora_components`，`设置…` 打开默认设置页；`编辑桌面` 进入可视化编辑模式。
  - 菜单显示前在需要时用 Alt 键解锁 + `SetForegroundWindow`，验证点击外部/菜单项可正常关闭（不在前台时菜单不会残留）。
- **可视化桌面编辑模式（原生分层窗口 + Direct2D 绘制，仅在编辑期间存在）**：
  - 编辑对象：`preset == Desktop` 且真实存在的组件窗口（当前为 `@local/fliex-clock` 与 `@local/developer-shortcuts`，即 FLIEX clock / Aevora Workspaces）。通过 base64 label 解析组件 ID + `RESOURCES.widgets` 判定，不包含未实现组件。
  - 覆盖层：独立线程创建 `WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE` 全屏窗口（覆盖虚拟屏幕），D2D `ID2D1DCRenderTarget` + 32bpp DIB + `UpdateLayeredWindow` 逐像素 alpha 绘制；全屏像素 alpha≈0 处鼠标穿透到桌面/任务栏/Dock（编辑期间 Dock/工具栏仍可用）。覆盖层退出时销毁并释放 DIB/DC/渲染目标，无常驻 WebView 或后台轮询；仅编辑期间每 30ms 轮询 Esc/Ctrl+Z/Ctrl+Y 及窗口存活。
  - 交互：未选中组件显示 1px 主色细边；选中组件显示 2px 边 + 8 个白色缩放手柄；拖动组件移动、拖动边/角缩放（最小 120×60）；移动/缩放均做 8px 网格吸附，并与屏幕边缘及其它组件边缘/中心做 8px 边缘对齐（对齐时绘制细引导线）；单击不会因微小抖动产生位移/写入。
  - 右键组件或编辑模式下右键桌面空白：原生菜单含 **完成编辑 / 撤销 (Ctrl+Z) / 重做 (Ctrl+Y)（可用时显示）/ 恢复默认布局 / 隐藏组件：<组件名>（选中时）/ 添加组件… / 更换壁纸… / 设置…**；`Esc` 退出编辑并自动保存（每次提交也立即原子写入）。
  - 隐藏组件调用现有设置状态（`by_widget.set_enabled(false)` + `write_settings`），会停止该组件并从编辑目标中移除；之后可在设置中心组件库重新启用。实测隐藏 Workspaces 后 `settings.json` 中 `@local/developer-shortcuts.enabled=false`、窗口销毁；测试后已重新启用。
  - 持久化：`%APPDATA%\com.seelen.seelen-ui\aevora-desktop-edit.json`：`{version, overrides: {widgetId: rect}, defaults: {widgetId: rect}}`。首次进入编辑模式时为未定制组件记录当前默认 rect；首次拖动提交时也记录起始默认 rect。`恢复默认布局` 将各组件设回记录的默认 rect（不再 reload WebView，避免 Workspaces 因 `availTop` 变化位移 +43px 的漂移），并作为一次可撤销操作。
  - 几何应用：`WidgetWebview::create` 在构建窗口后立即应用 override rect；`Handlers::set_self_position` 在非编辑状态下对已编辑组件强制回到 override rect（防止组件 JS 重新布局覆盖用户位置），编辑期间忽略组件自身位置请求（`恢复默认/撤销` 移除 override 时使用 1.5 秒 grace 允许组件自定位）。应用重启后 override 由 `aevora_desktop_edit.json` 加载并生效（已实测重启后时钟仍在拖动后的位置）。
- **真实交互验证（构建 17/18，全部使用真实鼠标/键盘事件）**：
  - 桌面空白右键 → 出现 4 项原生菜单（截图 `backup/v3/b16-desk-menu-crop.png`）；点击外部后菜单消失（`#32768` 枚举为 0）；菜单 `编辑桌面` → 出现全屏编辑覆盖层（`b16-edit-mode.png`：两组件细边 + 顶部提示条）；
  - 拖动时钟 `(450,300)→(700,480)` → 窗口 rect `[154,181,741,404]` → `[408,360,995,583]`（8px 吸附），选中/手柄/移动正常（`b16-edit-dragged.png`）；拖右下角手柄 → `[408,360,1120,664]`（`b16-edit-resized.png`）；
  - Ctrl+Z/Ctrl+Y → rect 在 `[408,360,995,583]` 与 `[408,360,1120,664]` 间切换、JSON 同步；右键组件菜单（`b16-edit-menu.png`）恢复默认布局 → 时钟回 `[154,181,741,404]`；菜单动作后再次右键仍能打开菜单（修复 Alt 键强抢前台导致二次菜单立即消失的问题，`b17-menu-repeat.png`）；
  - 单击不移动不产生 override（jitter 阈值）；拖动记录 `defaults`/`overrides`（`b17` 验证）；Esc 退出自动保存；重启应用后时钟仍在 `[408,360,995,583]`（`b17-restart-persist.png`）；
  - 构建 18 修复编辑开始即捕获默认 rect：恢复默认后时钟 `[154,181,741,404]`、Workspaces `[154,426,745,911]`，无 +43px 漂移（`b18-after-restore.png`）；编辑器菜单隐藏 Workspaces → `settings.json` enabled=false 且窗口销毁（`b18-hide-menu.png`），随后已重新启用；
  - 菜单 `添加组件…` → 真实打开设置中心“组件”页（`b18-settings-from-menu.png`），关闭正常。
  - 测试结束已清空编辑 override 文件（`{"version":1,"overrides":{},"defaults":{}}`）并重启应用，桌面恢复原始布局 `[154,181,741,404]` / `[154,426,745,911]`，当前壁纸仍为 `data/aevora-wallpaper-restored.jpg`（`final-desktop-1025.png`）。
- **构建/部署**：构建 18：`fliex/build.ps1 -SkipUi`，10:36:50 产出 `seelen-ui.exe`（63,848,448 字节，SHA256 `D47D2BA1649A2BE95807E965839E8F5EF243960353AADC348F5DA7990C3555A5`），手工替换 `runtime/seelen-ui.exe`（备份 `backup/v3/seelen-ui-10-21-build17.exe`），启动计划任务后执行 `slu.exe desktop aevora`；UAC 整包部署仍未完成。
- **说明/边界**：编辑覆盖层当前管理 WebView 桌面组件（时钟/Workspaces）；原生时钟（如启用）与 Dock/工具栏不在编辑对象内；多显示器下覆盖层覆盖整个虚拟屏幕，但组件移动吸附以虚拟屏幕边缘与其它组件为基准；组件的“添加”通过设置中心组件库完成，没有在原生菜单里另做选择器。

## 20. 设置中心组件/桌面分类收尾与设置内“编辑桌面”入口（2026-12-25 18:40–18:50）

- **桌面页（`/aevora_components`）**：移除原先嵌入桌面的旧“Aevora 原生布局编辑器”（长列表/组件目录/布局导入导出），页面收敛为：壁纸（本地图片/填充方式/恢复默认）、主题开关、强调色、桌面布局、更多桌面设置链接；新增“桌面布局 → 可视化编辑桌面” `编辑桌面` 按钮，调用新命令 `aevora_desktop_edit_start` 后关闭设置窗口，直接进入原生编辑覆盖层（实测：设置窗口消失、`AevoraDesktopEditOverlay` 出现、Esc 退出后覆盖层销毁；截图 `backup/v3/b19-desktop-edit-button.png`、`b19-edit-from-settings.png`）。
- **组件页（`/components`）按 4 分类规范拆分**：
  - **已启用组件**：真实已启用组件列表（精美工具栏、停靠栏/任务栏、Aevora Workspaces、FLIEX clock），每项含配置入口与启停开关；
  - **组件库**：未启用组件列表（壁纸管理器、窗口管理器、浮出面板、任务切换器、桌面时钟、Desktop Media Player、FLIEX music 等），可开启/配置；
  - **基础配置（原生布局与时钟）**：默认折叠的 `<details>` 区域，保留原 AevoraComponents 的原生时钟/布局 JSON/组件目录等高级功能（已验证展开后 `aevora_layout_state` 等设置专属命令仍正常加载；截图 `backup/v3/b19-settings-components.png`、`b19-settings-components-bottom.png`、`b19-settings-basic-config2.png`）。
- **后端命令**：`libs/core/src/handlers/commands.rs` 新增 `AevoraDesktopEditStart = @webview() @fallible() aevora_desktop_edit_start()`；`aevora_desktop.rs` 实现校验仅 `@seelen/settings` 可调用后启动编辑模式。
- **构建/部署**：构建 19 为完整 UI + Rust 构建（UI 17:50–17:54 成功，Cargo 17:54–18:39:13 完成，exit 0），产出 `seelen-ui.exe`（63,896,576 字节，SHA256 `FC64535316F3F39D664B460BBD8C3FDF9D808545B5A747E336EA34100D11892F`）；手工替换 `runtime/seelen-ui.exe`（备份 `backup/v3/seelen-ui-10-36-build18.exe`），启动任务后 `slu.exe desktop aevora`；桌面恢复默认布局 `[154,181,741,404]` / `[154,426,745,911]`。
- **仍未做**：玻璃透明度/字体/圆角（暂无安全的真实渲染变量，未放占位控件）、更多真实组件（日历/便签/文件架等原生宿主组件尚未实现）、UAC 整包部署（`slu.exe`/`slu-service.exe`/`sluhk.dll` 仍为旧构建手工替换策略）。

## 21. 新增真实桌面组件：便签与月历（2026-12-25 21:45–22:10）

- **新增两个真实可用的 Desktop 组件**（不依赖 Rust 重新编译；使用与 Aevora Workspaces 相同的 `@seelen-ui/lib` 第三方 Widget 打包路径，esbuild 输出为 `fliex/desktop-widgets/<name>`，部署到 `%APPDATA%\com.seelen.seelen-ui\widgets\<name>`）：
  - **便签** `@local/aevora-notes`（源码 `fliex/desktop-widget-source/notes/`，构建产物 `fliex/desktop-widgets/aevora-notes/`）：
    - 桌面玻璃卡片（与时钟/Workspaces 一致的低饱和深色玻璃 + 细高光边）；标题输入 + 多行正文，输入 420ms 防抖自动保存，右上角状态“保存中…/已保存/保存失败”；失焦/页面隐藏立即保存；
    - 数据通过 `SeelenCommand.ReadFile/WriteFile` 保存在组件专属数据目录 `data/local-aevora-notes/notes.json`（`title`/`body`），不写全局配置、不联网、无常驻定时器；
    - 悬停时调用 `setFocusable(true)`（离开/失焦恢复），单击后 `RequestFocus` 并聚焦输入框，因此在桌面组件默认 `focusable(false)` 下也能输入文字；
    - 默认物理位置由 `screen.avail*` 与 `devicePixelRatio` 计算（右上区域 300×236 逻辑像素）；编辑模式覆盖 rect 仍由 `set_self_position` 拦截生效。
  - **月历** `@local/aevora-calendar`（源码 `fliex/desktop-widget-source/calendar/`，构建产物 `fliex/desktop-widgets/aevora-calendar/`）：
    - 周一开头的 6×7 月历，今天以强调色圆角块高亮，非本月日期弱化，周末区分；上/下月与“今天”按钮；纯前端日期计算，无外部请求、无后台任务；
    - 默认位置左侧偏中（逻辑 `left=520, top=availTop+248`，264×248 逻辑像素）。
- **验证（真实加载/渲染，受全屏前台窗口限制未做真实点击输入）**：
  - 将两个组件目录放入用户组件目录后，资源监听自动记录 `Widgets changed`，组件出现在设置中心“组件库”；在 `settings.json` 的 `byWidget` 启用两项后重启应用并执行 `slu.exe desktop aevora`，窗口枚举出现：`便签 [2020,195,2515,584]`（随后随 `availTop` 重算为 `[2020,238,2515,627]`）、`月历 [858,409,1294,818]`，与时钟/Workspaces 并存；
  - `PrintWindow` 抓取窗口内容（无需抢前台）：月历显示“2026年12月”，12 月 1 日位于周二列、12 月 25 日（周五）高亮正确（`backup/v3/widget-calendar.png`）；便签成功读取含中文的 `notes.json` 并渲染标题“学习计划”和两行正文（`backup/v3/notes-printwindow-loaded2.png`），空状态显示“便签 / 写点什么…（自动保存）”（`backup/v3/notes-printwindow.png`）；
  - **未完成验证**：验证期间用户前台是全屏 Chrome，桌面组件按设计始终位于普通窗口下方且 tao 强制 `ALWAYS_ON_BOTTOM`（无法被临时置顶），因此没有向便签发送真实键盘输入来端到端验证 `WriteFile` 的输入保存路径；该路径代码与已实测的 `ReadFile` 同权限通道，待下次桌面可见时可补测（点击便签输入文字 → `notes.json` 更新 → 重启后恢复）。
  - 测试写入的示例便签内容已清空为默认 `{"title":"便签","body":""}`；两个组件保持启用状态。
- **构建/仓库**：本轮无 Rust/UI 主程序改动，`runtime/seelen-ui.exe` 仍为构建 19（63,896,576 字节，SHA256 `FC645353…D11892F`）。新增源码与构建产物已提交；后续部署组件只需 `node fliex/desktop-widget-source/<notes|calendar>/build.mjs` 并把 `fliex/desktop-widgets/<name>/*` 复制到 `%APPDATA%\com.seelen.seelen-ui\widgets\<name>`，然后在设置中心组件库启用。

## 22. 设置中心新 UI、玻璃透明度后端与正式包部署（2026-12-26 08:20–10:55）

- **玻璃透明度（真实渲染变量）**：
  - 新增后端 `src/background/aevora_appearance.rs`：`aevora_appearance_get` 返回 `{glassOpacity, minGlassOpacity:40, maxGlassOpacity:100}`；`aevora_appearance_set_glass(opacity)` 钳制到 40–100、原子写入 `%APPDATA%\com.seelen.seelen-ui\aevora-appearance.json`（`{version:1, glassOpacity}`），并向所有打开的 webview `eval` 设置 CSS 变量 `--aevora-glass`（同时监听 DOMContentLoaded）。
  - `libs/core/src/handlers/commands.rs` 新增 `AevoraAppearanceGet` / `AevoraAppearanceSetGlass`；`src/background/main.rs` 注册模块。
  - 组件端：`notes`、`calendar`、`workspaces` 启动时调用 `aevora_appearance_get` 设置 `--aevora-glass`；CSS 使用 `rgb(... / calc(alpha * var(--aevora-glass, 1)))`（便签/月历整卡、Workspaces 磁贴 `--glass-alpha` 乘以变量）。`GlassSection.tsx` 位于“外观”页（与 `Modes` 并排），滑块 40–100/步进 5 + 百分比，80ms 防抖调用 `aevora_appearance_set_glass`，并通过 `state/glass.ts` 串行化写入/刷新顺序。设置窗口 `#root` 在新 UI 中保持不透明主题底色（`--base`），玻璃设置作用于 Aevora 自有卡片（便签/月历/Workspaces）。
  - **实测（不抢前台，PrintWindow 像素对比）**：写入 `aevora-appearance.json` `glassOpacity=60` 并重启后，便签窗口中心像素 `(26,26,27)→(21,21,22)`、背景 `(24,24,25)→(15,15,16)`；月历中心 `(13,13,14)→(8,8,9)`、背景 `(22,22,23)→(14,14,15)`（`backup/v3/glass60-notes.png`、`glass60-calendar.png`）；重置为 100 并重启后恢复 `(26,26,27)/(24,24,25)` 与 `(13,13,14)/(22,22,23)`（`glass100-notes.png`、`glass100-calendar.png`），当前文件为 `{"version":1,"glassOpacity":100}`。Workspaces 使用同一变量（CSS 已构建并部署到 AppData），PrintWindow 对 Workspaces 返回全黑未做像素对比；`aevora_appearance_set_glass` 的实时 eval 路径与滑块真实点击本轮未在用户活跃操作时自动化点击（用户前台在播放学习视频），命令已确认包含在运行 exe 中（字符串出现各 1 次）。
- **设置中心新 UI（由 Codex 会话重做，已合并保留）**：
  - 新工作室风格布局：左侧品牌轨 + 8 项导航（桌面 / 组件 / Dock / 外观 / 交互 / 系统 / 实验功能；扩展分组含 插件管理、实验功能），浅色/深色/跟随系统三态 `mode.tsx`，红色品牌强调；
  - 桌面页：壁纸预览（当前壁纸/更换/轮换/调整/恢复）、填充方式图标卡片（填充/适应/拉伸/居中/平铺/跨屏）、壁纸轮换（接入现有 Wall 配置）、外观主题、桌面布局（编辑桌面/管理组件/多屏布局）、桌面效果、显示设置；`编辑桌面` 仍调用 `aevora_desktop_edit_start`；
  - 外观页：`Modes` + `GlassSection` 并排，下接强调色/主题与资源管理；保留旧路由兼容；
  - 组件页保留“已启用组件 / 组件库 / 基础配置（折叠）”结构；Dock 预览与自动隐藏恢复同步调整（`weg` 相关）。
- **正式构建与部署**：
  - 09:47–10:16 生产构建（UI 09:47:55 开始，Cargo 09:50:59–10:15:16，`sluhk` 至 10:16:37，exit 0），后续增量重链至 10:30:35；因 runtime 仍是 09:12 旧版且 Codex 会话忙碌未部署，本会话于 10:40 手工替换 `runtime/seelen-ui.exe`（64,050,688 字节，SHA256 `1FFBD1ED98BF53FE4CFBD3B03CA82ED357C4306AEBDDA94C56DE4393CDCCF4F6`，与 `target/release/seelen-ui.exe` 哈希一致；旧 exe 备份 `backup/v3/seelen-ui-09-12-build21a.exe`），启动任务并执行 `slu desktop aevora`；桌面组件（时钟/Workspaces/便签/月历）、Dock 与工具栏正常加载。
  - 09:14 Codex 会话已用 `fliex/deploy.ps1` 完成一次整包部署（`backup/deploy.log`，备份 `backup/deploy-backup-20261226091400751`，含 `slu.exe`/`slu-service.exe`/`sluhk.dll`/static）；之后源码又经 UI 修正并重编，本次仅手工替换了 `seelen-ui.exe`。
- **仓库**：Codex 会话已提交并推送 `ea634b81b feat: glass appearance settings, compact settings center and Dock auto-hide recovery`（包含本会话的 `aevora_appearance.rs`、GlassSection、组件 CSS/JS 以及全部新设置 UI 改动）；本审计节随后单独提交。但仍遗留：滑块真实点击→实时 eval 路径实测、便签键盘输入保存端到端实测、`slu.exe`/服务等附属文件与 10:30 `seelen-ui.exe` 的完全同步。

## 23. 新增待办清单组件与运行目录附属文件同步（2026-12-26 11:22–11:35）

- **新增桌面组件“待办清单” `@local/aevora-todo`**（源码 `fliex/desktop-widget-source/todo/`，构建产物 `fliex/desktop-widgets/aevora-todo/`，已复制到 `%APPDATA%\com.seelen.seelen-ui\widgets\aevora-todo` 并在 `settings.json` 启用）：
  - 玻璃卡片风格与便签/月历一致（`--aevora-glass` 玻璃变量、20px 圆角、细高光边）；头部计数“未完成/总数 + 保存状态”；
  - 列表项：自定义勾选框（完成态蓝色 ✓ + 删除线 + 文本弱化）、点击文本/勾选框切换完成、悬停显示删除 ×；输入框 + “+” 按钮（回车添加）；空状态“暂无待办，添加一项吧”；
  - 数据用 `SeelenCommand.ReadFile/WriteFile` 持久化到组件数据目录 `data/local-aevora-todo/todo.json`（`{items:[{id,text,done}]}`），输入 350ms 防抖保存，页面隐藏时立即保存；无网络/无轮询；
  - 悬停切换窗口可聚焦（同便签的 `setFocusable` + `RequestFocus` 策略），默认位置在右上便签下方（逻辑 `left=availWidth-328, top=availTop+118+250+24`，300×250 逻辑像素）；作为 Desktop 组件自动被桌面编辑模式管理。
- **验证（真实加载/渲染；因前台全屏视频未做真实点击）**：
  - 重启后窗口枚举包含 `待办清单 [2020,647,2515,1059]`，与时钟/Workspaces/便签/月历并存；
  - `PrintWindow` 抓取：空态显示“待办清单 / 0 项 / 已保存 / 暂无待办，添加一项吧 / 添加待办，回车确认 +”（`backup/v3/todo-empty.png`）；
  - 预置 `todo.json`（3 项，其中 1 项已完成）后资源监听触发重载，抓取显示“1/3 已保存”、未完成项空心勾选框、已完成项蓝色 ✓ 与删除线、文本与计数正确（`backup/v3/todo-loaded.png`）；随后 `todo.json` 已清空为 `{items:[]}`；
  - 期间日志有一次 `Liveness prove failed for @local/aevora-todo (attempt 1/5), reloading webview`（热重载瞬态），后续重载无告警；
  - **未完成验证**：点击勾选/删除/回车添加与 `WriteFile` 输入保存路径未做真实点击端到端（与便签相同，待桌面不被全屏窗口遮挡时补测）。
- **运行目录附属文件同步**：将 `source/target/release` 的 `slu.exe`（10,736,128 字节）、`slu-service.exe`（2,036,224 字节）、`sluhk.dll`（389,632 字节）同步到 `runtime/`，旧文件备份为 `backup/v3/slu-08-49.exe`、`slu-service-08-50.exe`、`sluhk-09-13.dll`；`runtime/seelen-ui.exe` 仍与 target 哈希一致（`1FFBD1ED…F4F6`）。重启任务并 `slu desktop aevora` 后全部组件与 Dock/工具栏正常。
- **仓库**：新增组件源码与构建产物提交（`feat(todo): add desktop todo list widget`）；当前环境 `aevora-appearance.json` 为 100，便签/待办内容为空，桌面共启用 5 个 Aevora 自有桌面组件（时钟、Workspaces、便签、月历、待办清单）。

## 24. 布局稳定性与日志/翻译开销优化（2026-12-26 11:40–12:25）

- **新桌面组件位置漂移修复**：`notes` / `calendar` / `todo` 的 `defaultRect()` 不再使用 `screen.availTop`（启动早期顶部工具栏的 AppBar 预留尚未注册时为 0，之后为约 29 逻辑像素，导致卡片在资源热重载后向下跳 43px）；改为固定逻辑 top（便签 118、月历 248、待办 118+250+24），只保留水平 `availLeft/availWidth` 计算。
  - 重新构建三个 widget bundle 并部署到 AppData 后实测：连续两次触发资源重载，便签保持 `[2020,195,2515,584]`、月历 `[858,409,1294,818]`、待办 `[2020,647,2515,1059]`，不再跳动。
- **Workspaces 组件重复 `availTop` 偏移修复**：`fliex/desktop-widget-source/workspaces/ui.ts` 的 `measureAndPosition()` 中 `topBase` 原为 `screen.availTop + screen.height*0.295 + offsetY*zoom`，导致工具栏预留注册后整体多下移 43px（在 `[154,426,745,911]` 与 `[154,469,745,954]` 间随启动时序随机变化）；去掉重复的 `availTop`（底部可用高度仍含 `availTop`，最小 top 夹取保留）。重建 developer-shortcuts bundle 并部署后，实测两次重载均稳定在原始位置 `[154,426,745,911]`。
- **翻译缺失日志刷屏与重复查找优化**：
  - 根因：`libs/ui/svelte/utils/i18n.ts` 在 locale 缺少 key 时即使成功回退英文也每次 `console.error`，且 `@seelen/weg-preview` 的媒体按钮（`media.play/pause/next/previous`）在 zh-CN.yml 缺少键（按仓库规则不直接修改非英文 i18n 文件），每次悬停/重渲染都会经 WebView 控制台写入大量 `ERROR` 日志（历史日志中 `no translation found for zh-CN.media.*` 累计数百条，另有 `app_menu.jump_list_*` 缺键）。
  - 修复：`i18n.ts` 的 `translate` 在 locale 缺失时静默回退英文，只有 locale 与英文都缺失（或值非字符串）时才用去重集合 `warnedMissing` 记录一次 `console.warn`；减少重复对象遍历与日志转发开销。
  - `libs/ui/svelte/components/MediaTransport.svelte`：中文环境下直接使用本地标签 `上一首/播放/暂停/下一首`（按 `navigator.language` 判断，不改 i18n 文件），非中文仍走 `$t("media.*")`，避免每次渲染解析缺失键；已在构建后的 `dist/svelte/weg-preview/index.js` 确认中文标签与新的 warn-once 逻辑已打包。
- **构建/部署（构建 22）**：完整 UI + Rust 构建 11:50–12:21:26 完成（Cargo 31m48s，exit 0）；手工替换并同步 `runtime/seelen-ui.exe`（64,050,688 字节，SHA256 `ABD8A07C6401504DC33E7EAC24F57F97A15025E709870879D46A04970AED90E2`）、`runtime/slu.exe`（10,736,128 字节，`53872248…F8F3A6`）、`runtime/slu-service.exe`（2,036,224 字节，`47BA7572…D53A95`），`sluhk.dll` 哈希相同未变；旧文件备份 `backup/v3/seelen-ui-10-30-build21b.exe`、`slu-09-54.exe`、`slu-service-09-54.exe`。启动任务并 `slu desktop aevora` 后，停靠栏/工具栏/时钟/Workspaces/便签/月历/待办清单全部正常，位置稳定。
- **说明**：媒体控件新中文标签与缺失键仅告警一次的行为已通过构建产物确认；因用户前台持续全屏播放视频，未进行真实悬停 dock 触发 weg-preview 的日志无刷屏现场复验。

## 25. 组件图标区分、玻璃滑块实时链路与便签输入实测（2026-12-26 12:30–12:50）

- **组件图标区分**：为三个 Aevora 自有组件更换非默认图标（`metadata.yml` 与构建产物同步、已复制到 AppData widgets）：便签 `BiSolidNote`、月历 `LuCalendarDays`、待办清单 `LuListTodo`（均确认存在于 `dist/icons`；设置中心组件库中已实际渲染为便签/清单图标，不再与 Workspaces 共用 `PiCodeFill`）。
- **玻璃透明度滑块实时链路已实测（补完此前未验项）**：桌面空闲（前台 Progman）时打开设置 → 外观，真实界面显示“玻璃透明度 / 玻璃基底不透明度”滑块（100%）；点击滑块约 65% 位置后：
  - 后端立即写入 `aevora-appearance.json`：`{"version":1,"glassOpacity":65}`（80ms 防抖 `aevora_appearance_set_glass` 生效）；
  - 前端 `eval` 实时更新所有 webview 的 `--aevora-glass`：无需重载/重启，屏幕桌面可见区域 Workspaces 卡片像素 `(20,20,21)→(17,17,17)`（壁纸未变区域像素保持不变），证明滑块 → 命令 → eval → CSS 变量 → 组件渲染全链路真实生效；
  - 点击滑块回到 100% 后文件恢复 `glassOpacity:100`、像素恢复 `(20,20,21)`（截图对比 `backup/v3/glass-live-before.png` / `glass-live-after.png` / `glass-live-reset.png`），随后关闭设置窗口恢复正常。
- **便签真实输入/保存已由用户操作验证**：用户此前启用便签并输入中文内容，`data/local-aevora-notes/notes.json` 已包含 `{"title":"便签","body":"天天开心\n"}`，说明聚焦切换、键盘输入、防抖 `WriteFile` 保存路径实际可用；随后用户在设置中心组件库停用了便签/月历/待办清单（`settings.json` 中三项 `enabled:false`），本会话尊重用户设置未重新启用，便签数据保留。当前桌面启用组件为：停靠栏、精美工具栏、FLIEX clock、Aevora Workspaces。
- **日志情况**：构建 22 启动（12:22）后日志无 `no translation found` ERROR 刷屏，仅有 1 条 `Liveness prove failed for @local/developer-shortcuts` 热重载瞬态 WARN；`aevora-appearance.json` 当前为 100。
- **仓库**：组件 metadata/构建产物与本审计节提交（`chore: polish widget icons and document live glass verification`）。

## 26. 新增“性能监视”桌面组件（2026-12-26 12:55–13:15）

- **新增真实桌面组件“性能监视” `@local/aevora-performance`**（源码 `fliex/desktop-widget-source/performance/`，构建产物 `fliex/desktop-widgets/aevora-performance/`，已复制到 `%APPDATA%\com.seelen.seelen-ui\widgets\aevora-performance`，处于组件库未启用状态）：
  - 使用现有 Seelen 系统信息 API：`GetSystemCores` / `GetSystemMemory` 读取初值，`subscribe(SeelenEvent.SystemCoresChanged / SystemMemoryChanged)` 接收后端系统轮询推送，实时显示 CPU 平均使用率（%）、核心数与平均频率、内存使用率（%）与“已用/总量 GB”双进度条；无数据时显示不可用占位而非伪造数据；
  - 仅当页面可见时以 15s 低频率兜底刷新（防止推送暂停后数值停滞），无网络、无其他后台任务；
  - 玻璃卡片沿用 `--aevora-glass` 变量、20px 圆角、细高光边与便签/月历/待办统一视觉；悬停/指针事件无输入控件，无需聚焦切换；
  - 默认位置逻辑 `left=availLeft+900, top=248`（264×190），避开月历槽（左 520..784）、便签/待办（右上 x≈1380+）和 Dock（底部），实测窗口 `[1485,409,1921,723]`。
- **验证**：临时在 `settings.json` 启用并重启后，窗口 `性能监视 [1485,409,1921,723]` 正常创建；`PrintWindow` 抓取显示真实运行数据：`CPU 6% / 22 核心 · 1.2 GHz`、`内存 57% / 17.9 / 31.5 GB`（`backup/v3/widget-performance.png`），无日志报错；随后按桌面整洁偏好恢复为 `enabled:false`（组件库可见，用户可随时开启）。设置中心组件库截图 `backup/v3/b26-components-with-performance.png` 可见 性能监视（LuActivity）、月历（LuCalendarDays）、便签（BiSolidNote）、待办清单（LuListTodo）四项均带独立图标、描述与配置/开关。
- **当前桌面状态**：仅停靠栏、精美工具栏、FLIEX clock、Aevora Workspaces 启用；便签/月历/待办清单/性能监视在组件库中可随时开启；设置窗口已关闭，`aevora-appearance.json` 为 100。
- **仓库**：本轮无 Rust/UI 主程序改动，`runtime/seelen-ui.exe` 仍为构建 22（SHA256 `ABD8A07C…D90E2`）；新增组件源码/产物与文档提交。

## 27. 性能优先：桌面组件 liveness 降频与构建 23 基线（2026-12-26 13:20–13:55）

- **桌面组件 liveness 探活降频**：`src/background/widgets/loader.rs` 原实现对所有可见 widget 每 5s 发一次 `internal::liveness-ping` 并要求 3s 内回 pong，像时钟/Workspaces/Dock/工具栏这类常驻可见桌面组件会持续唤醒共享 WebView2 渲染进程与 IPC。
  - 新增 `DESKTOP_LIVENESS_PROVE_INTERVAL = 30s`：在 `start_liveness_prove()` 通过 `RESOURCES.widgets` 读取组件 `preset == Desktop`，桌面组件按 30s 探活，其它（懒加载弹窗/浮出层等）保持 5s 快速探活与 5 次重试恢复逻辑不变；
  - 效果：桌面组件常驻后台探活往返从每 5 秒降到每 30 秒（约减少 83% 的探活唤醒），仍保留 5 次失败自动 soft-restart 与最终错误对话框兜底。
- **玻璃透明度文案补齐**：`GlassSection.tsx` 描述更新为“便签、待办、月历、性能监视与工作区卡片”，与当前已实现的玻璃变量范围一致（仍位于“外观”页）。
- **构建/部署（构建 23）**：完整 UI + Rust 构建（13:23–13:43:53，exit 0）；手工替换并同步：
  - `runtime/seelen-ui.exe` 63,913,472 字节，SHA256 `61AB1289524B19F9F2EE9BB01DBC0006EAFBF92E34F10193469F0E581A08E118`；
  - `runtime/slu.exe` 10,736,128 字节，SHA256 `6D1CB6B316F84976D7CA72C5291DC1D6138BD7AD9984C4C5E21A9DFF9A07DA7B`；
  - `runtime/slu-service.exe` 2,036,224 字节，SHA256 `572260ECFDF53B64CDB4C745D74B2204D3E2FD64670DCA7ACBE39437E3900510`；
  - `sluhk.dll` 哈希相同未变；旧文件备份 `backup/v3/seelen-ui-12-21-build22.exe`、`slu-11-53.exe`、`slu-service-11-50.exe`。启动任务并 `slu desktop aevora` 后时钟/Workspaces/Dock/工具栏正常。
- **性能实测（构建 23 重启后静置 12s，15s 采样，`backup/v2-metrics-dec26.csv` Label=build23-clean-4widgets）**：
  - 8 进程 / 1 renderer / 6 WebView2；WS 650.6 MB，**Private 330.0 MB**，PrivateWS 248.3 MB；线程 502 / 句柄 4685；
  - CPU 296.9 ms/15s = 1.97% 单核 = **全核 0.09%**（GPU 未计入）；
  - 进程分解（Private）：GPU 130.9、renderer 58.5、host 76.0、browser 38.7、utility 11.0+7.9、crashpad 3.3、service 3.7 MB；
  - 对比此前启用待办等 5 个桌面组件时（11:26）Private 382.3 MB / renderer 85.5 MB / GPU 165.2 MB，当前仅保留用户启用的 4 个基础组件后私有内存下降约 52 MB、renderer 下降约 27 MB、GPU 下降约 34 MB。
- **已知高水位**：同日 13:20 在多次打开/关闭设置后测得共享 renderer Private 曾升至 191.2 MB（关闭设置约 40s 后回落到 126.7 MB，总 Private 约 443 MB），仍高于冷启动 58.5 MB；共享 renderer  + 设置页 React 堆的内存归还问题尚未彻底解决（设置关闭后 V8 堆不立即归还 OS），列为后续性能优化项。
- **当前状态**：桌面启用组件仅 停靠栏、精美工具栏、FLIEX clock、Aevora Workspaces；便签/月历/待办清单/性能监视保留在组件库可随时开启；`aevora-appearance.json` 为 `glassOpacity:100`；设置窗口关闭。
- **仓库**：更改 `loader.rs`、`GlassSection.tsx` 与本审计节提交并推送（`perf: slow desktop widget liveness probes and refresh baseline`）。

## 28. 新增“专注计时”组件与产品组件库完善（2026-12-26 15:45–16:00）

- **新增桌面组件“专注计时” `@local/aevora-focus`**（源码 `fliex/desktop-widget-source/focus/`，构建产物 `fliex/desktop-widgets/aevora-focus/`，已复制到 `%APPDATA%\com.seelen.seelen-ui\widgets\aevora-focus`，组件库未启用状态）：
  - 番茄工作法：`专注 25` / `休息 5` 模式切换、开始/暂停/继续/重置、大号倒计时 `25:00`、状态（专注/专注中/休息/休息中）、底部“今日完成 N 个专注”；专注完成自动切换到休息并累计完成数，休息完成切换回专注；
  - 仅在计时运行期间以 250ms 间隔更新（基于 `endAt` 时间戳防漂移），暂停/重置/完成后清除定时器，无后台常驻定时器、无网络；
  - `focus.json`（`{mode, sessions}`）通过组件数据目录 `data/local-aevora-focus/` 的 `ReadFile/WriteFile` 持久化模式与完成数；运行中状态不跨重启保存；
  - 玻璃卡片沿用 `--aevora-glass`、统一 20px 圆角与高光边；图标 `LuTimer`（组件库中不与其他组件重复）；
  - 默认位置逻辑 `left=availLeft+900, top=470`（264×186），位于性能监视槽位下方、避开 Dock 窗口（最初 top=480 实测窗口 `[1485,792,1921,1099]` 与 Dock 窗口顶部 8px 重叠风险，已上调 10 逻辑像素至 470 后重新构建）。
- **真实交互实测**：桌面空闲时临时启用该组件，重启后窗口正常显示 `25:00`、`专注 25 / 休息 5`、`开始 / 重置`、`今日完成 0 个专注`（`backup/v3/focus-initial.png`）；真实点击“开始”后 2.4s 抓取显示 `24:58`、右上状态 `专注中`、按钮变为 `暂停`（`backup/v3/focus-running.png`）；随后点击暂停并恢复组件库未启用状态，重启后桌面仅保留停靠栏、精美工具栏、FLIEX clock、Aevora Workspaces。
- **Aevora 自有可选组件库现状**：便签（BiSolidNote）、月历（LuCalendarDays）、待办清单（LuListTodo）、性能监视（LuActivity）、专注计时（LuTimer），均可按需开启、支持 `--aevora-glass` 玻璃透明度、由桌面可视化编辑模式统一管理布局持久化；当前全部保持未启用（尊重用户精简桌面设置）。
- **仓库**：本轮无 Rust/UI 主程序改动，`runtime/seelen-ui.exe` 仍为构建 23（`61AB1289…E118`）；组件源码/构建产物与本审计节提交。

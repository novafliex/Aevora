# 托盘常驻与桌面切换 / 打开应用卡住修复（2026-12-21，更新 12-22）

## 0. 微信等应用窗口卡死（2026-12-22 实锤根因）+ 企业级加固清单

- 现象：点 Dock 上微信图标弹出「应用预览」后，微信窗口标题栏关闭按钮悬停变红、窗口无法点击/拖动；
  Aevora 弹出「部件『应用预览』停止响应的次数过多」。
- 根因：`app_previews` 的快照回退用 `win_screenshot` 的 `capture_window`（`PrintWindow`）截图目标
  窗口。`PrintWindow` 会向目标进程 UI 线程同步发送 `WM_PRINT` 并等待其重绘；微信/QQ 等 Qt 应用
  UI 线程忙（恢复、加载会话、动画）时被卡住，表现为目标应用假死、预览组件自己也被拖死。
- 修复 A（预览截图）：快照回退改用 `capture_window_ex(…, Using::BitBlt, Area::ClientOnly, …)`——
  BitBlt 只读取窗口已在屏幕上绘制的像素，不向目标进程发送任何消息，不会阻塞目标应用；实时预览
  仍走 DWM thumbnail。
- 修复 B（锁内 reload）：liveness 超时重载、会话恢复批量重载原先在持有
  `TracedMutex<WidgetDeployments>` 锁时调用 `window.reload()`（跳主线程、可能长时间占用），正是
  12-21 12:50 日志中 5s+ 锁等待的直接元凶。改为 `begin_soft_restart()` 在锁内只取句柄、锁外 reload
  （`WidgetPod::request_soft_restart` / 会话恢复批量收集后统一 reload）。
- 修复 C（锁内 emit）：`trigger_widget_inner` / `flush_pending_trigger` 在 `PENDING_TRIGGERS` 锁内
  `emit_to`（同样跳主线程）。改为锁内只做就绪判断/摘除，锁外发送。
- 修复 D（explorer 探测缓存）：`is_explorer_running()` 结果缓存 2 秒，dock 每次启动应用不再全量
  扫描进程表。
- 修复 E（锁屏下激活报错）：dock `foreground-or-run-app` 在非交互会话直接跳过，不再产生
  "Failed to set foreground window" 误报。
- 修复 F（托盘加固）：桌面切换用 CAS 防并发；新增 `shutdown()` 在应用退出时移除托盘图标；
  菜单/tooltip 走 i18n（`en.yml` 仅英文键，其他语言由 translate 流程处理）。
- 修复 G（电源事件越权恢复）：`suspend_on_game_mode` 的 resume 在托盘 Windows 桌面模式下不再
  自行拉起 Aevora 桌面。

## 1. 打开其他应用窗口不出现（卡住）

- 现象：Aevora 运行时从 Dock/桌面点击应用，应用窗口长时间不出现。
- 根因：`WindowsApi::execute` 首先调用 `shell_execute_through_explorer()`，它通过 `IShellWindows` →
  `IShellDispatch2.ShellExecute` 让 explorer 启动进程。该 COM 调用同步、无超时，并依赖
  explorer 的 ShellWindows；当 Aevora 作为 shell 接管桌面时 explorer 不运行，激活该 COM 服务会等到 DCOM
  超时，且所有启动请求都阻塞在这条路径上。
- 修复（`source/src/background/windows_api/mod.rs`）：仅当当前会话存在 `explorer.exe` 进程时走
  `shell_execute_through_explorer`，否则直接回退到 `ShellExecuteExW`；新增 `is_explorer_running()`
  （`sysinfo` 刷新进程，按 `explorer.exe` + 当前 session 匹配）。保留了原路径（explorer 运行时行为不变）。
- 验证：`cargo check --offline --locked -j 1 -p seelen-ui --features fliex-local` 通过（日志
  `backup/v3/cargo-check-tray.log`，待本次构建完成后确认）。实机复现待用户在启用 Aevora 桌面后验证。

## 2. 托盘常驻 + 桌面切换

- 用户要求：Aevora 改为托盘常驻，可切换 Windows 原始桌面 / Aevora 桌面；当前（开发阶段）保持
  Windows 原始桌面不被改动，软件在托盘等待。
- 实现：新增 `source/src/background/aevora_tray.rs`（Win32 `Shell_NotifyIconW` 独立消息线程，
  无新依赖）：
  - 启动默认状态 `AEVORA_DESKTOP_ACTIVE = false` = **Windows 原始桌面**：`app.rs` 启动时
    `WIDGET_MANAGER.suspend_all()` + `SeelenWeg::restore_native_taskbar()`，不再自动
    `hide_native_taskbar()`，不创建 webview；native host 因 `GAME_MODE_ACTIVE` 为隐藏状态。
  - 托盘图标（应用内嵌图标 resource 32512，失败回退 `IDI_APPLICATION`），左键/右键均弹出菜单：
    - `使用 Aevora 桌面`（当前桌面时勾选）：`hide_native_taskbar()` + `WIDGET_MANAGER.resume_all()`
    - `使用 Windows 原始桌面`（当前桌面时勾选）：`WIDGET_MANAGER.suspend_all()` + `restore_native_taskbar()`
    - `打开 Aevora 设置`、`退出 Aevora`
  - 处理 `TaskbarCreated`（explorer 重启后重建托盘图标）；`set_aevora_desktop` 切换后刷新 tooltip。
  - 状态仅内存保存，不写 `settings.json`/`state.yml`/`aevora-layouts.json`，不改用户配置。
- 门控：`is_aevora_desktop_active()` 被加入原有的 `is_weg_enabled()` 判断处：
  - `src/background/app.rs`（启动与 `on_settings_change`）
  - `src/background/widgets/weg/mod.rs`（`listen_for_taskbar_changes` 回调）
  - `src/background/platform/hook/windows/mod.rs`（raw win event 钩子）
- 当前桌面未动：Windows 原生桌面（explorer PID 34852），`Seelen UI Service` 任务仍为 Disabled，
  `seelen-ui`/`slu-service` 进程为 0。

## 3. 后续

- 本次为源码改动，尚未构建/部署 runtime；`smoke` 实机验证需用户确认后再部署（参见
  `source/fliex/deploy.ps1`、`docs/desktop-switch-classic.md`）。

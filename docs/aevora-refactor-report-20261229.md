# Aevora 桌面体验重构报告

日期：2026-12-29
工作区：`D:\Software\Aevora\source`
分支：`aevora/refactor-20261228`
基线提交：`9bf023bd2`（fix: preserve baseline desktop, wallpaper, media and dock fixes）
集成提交：本报告所在提交（见 `git log -1`）

## 一、交付概览

本轮在保留现有配置、上游许可与归因、既有桌面/Dock/壁纸/媒体修复的前提下，完成了：

1. **统一 Aevora 设计系统**：新增 `design-tokens.css` 与全局样式重写；设置中心、Dock、媒体胶囊、顶部状态栏、快捷面板、托盘、菜单、弹窗和引导共用语义色/圆角/间距/动效/字体 token。
2. **设置中心信息架构重组**：收敛为 6 个一级页面（桌面 / 组件 / Dock / 外观 / 交互 / 系统），旧地址保留重定向与兼容别名；新增设置页统一圆角、间距、控件高度与紧凑布局。
3. **全局外观真实生效**：`aevora-appearance.json` 升级为 v2（向后兼容 v1），全局主题/强调色/材质/透明度/字体/动效/组件独立外观与媒体宽度由 Rust 在 WebView 启动前注入 CSS 变量，并实时推送到所有已打开窗口；Dock 与媒体胶囊支持继承或独立外观及重置。
4. **桌面组件体系**：统一原生时钟配置（秒/24 小时制/日期/对齐/字体/字重/字号/颜色/日期格式/语言）；新增通用多实例 `@local/aevora-workspace` 桌面工作区（应用/文件夹/文件/网页入口、布局、外观配置、错误提示与失效处理）；修复多实例桌面编辑几何覆盖键冲突。
5. **默认 Aevora Signature 布局与首启引导**：首次没有布局文档时自动创建含原生时钟的 Signature 布局（不覆盖已有文档）；3 步可跳过引导支持布局选择、编辑说明与基础外观调整，可从系统页重新打开。
6. **Windows 原生优先与右键菜单**：移除全局 `WH_MOUSE_LL` 鼠标钩子与模拟 Alt 抢前台逻辑；普通桌面/文件/快捷方式右键完全交还 Explorer；编辑桌面入口移到托盘菜单与设置页，编辑模式仅响应编辑覆盖层自身右键。
7. **顶部状态栏与弹出面板统一重构（协作终端完成并已合入）**：统一 `--aevora-panel-*` 设计变量与三种面板预设（玻璃深色/玻璃浅色/极简平面）、透明度/模糊/密度；共享 popover 组件与 SCSS；主弹窗 Esc/可见性生命周期与后端单面板互斥；快捷控制中心 v2 配置（共享持久化、Wi-Fi/蓝牙/勿扰/亮度/音量/电池降级与详情）；通知按应用分组/空态收缩/真实 DND；媒体面板无会话隐藏、未知时长处理、输出设备与音量、高级设置迁入设置中心；网络/蓝牙/键盘/托盘/日历统一视觉。详见 `docs/aevora-popover-refactor.md`。
8. **设置 QA 与稳定性修复集成**：合并 settings-qa 的快捷键编辑/冲突保护/系统组合保护、保存失败回读、重启提示、实例安全重置、组件库定位与四份设置补丁语义；快捷键仅在 Aevora 桌面激活时注册，切回原生桌面释放全局快捷键。

## 二、关键实现与文件

### 1. 统一外观/设计系统
- `src/background/aevora_appearance.rs`：v2 配置、校验/钳制、序列化、bootstrap 注入与实时广播；注入 `--aevora-*`、`--system-accent-*`、`--slu-std-ui-*`、`--color-gray-*`、面板 `--aevora-panel-*`、`--aevora-widget-*`，并同步字体与减弱/关闭动效。
- `src/ui/react/settings/state/appearance.ts`：与后端一致的本地即时预览；`patchAppearance` 串行写回与已确认值/待写草稿分离，失败不会覆盖更新预览。
- `src/ui/react/settings/styles/design-tokens.css`、`styles/global.css`、`modules/aevora/aevora.module.css`：语义 token、亮暗主题、Ant Design 控件覆盖与设置中心布局。
- 共享样式接入：`src/ui/svelte/weg/styles/global.css`、`context-menu/app.svelte`、`fancy-toolbar/styles/global.css`、默认主题 `quick-settings.scss`、`tray-menu.scss`、`tooltip.scss`；Rust 主题默认变量通过内联变量与 `color-scheme` 覆盖。

### 2. 设置中心 6 页与兼容路由
- `components/navigation/{index.tsx,routes.tsx}`、`router.tsx`、`components/layout`、`components/header`、`app.tsx`、`mode.tsx`。
- 新页面：`modules/aevora/{Desktop,Components,Dock,Appearance,Interaction,System}.tsx`。
- 兼容旧路径：`/aevora_components`、`/resources`、`/shortcuts`、`/common`、`/performance`、`/about`，以及导航选中别名（`/widget`、`/monitors`、`/specific_apps`、`/security`、`/developer` 等）。
- 组件页：已启用/组件库/工作区管理/扩展插件/原生布局高级区；配置链接正确跳转 Dock/桌面/组件配置；支持 `/components#component-library` 锚点定位（含 HashRouter 兼容）。
- 交互页：Windows 原生窗口管理说明、高级 WM 可选开启确认、Windows 多任务设置入口、鼠标操作、快捷控制/快捷键与高级交互链接。
- 系统页：启动与语言、性能模式、配置导入/导出、恢复原生桌面/切换 Aevora 桌面、Windows 设置入口、高级设置折叠区（仅真实可用控件）。

### 3. 组件与桌面
- `modules/aevora/WorkspaceManager.tsx`：多实例工作区管理（名称、布局、材质、透明度、圆角、图标大小/间距、标题显示、入口增删改/排序/选择文件）；窄屏自适应；滑杆使用原生 range 避免 Preact/AntD Slider 在组件页直接加载时的焦点异常。
- `fliex/desktop-widget-source/workspace/*` 与 `src/static/widgets/aevora-workspace/*`：构建后的桌面工作区 WebView，支持原生图标包、玻璃/纯色/无背景、独立定位（受桌面编辑覆盖保护）、无效目标提示。
- `src/background/widgets/loader.rs`：多实例桌面组件有真实实例时不再补建空默认 pod。
- `src/background/aevora_desktop.rs`：`aevora_desktop_reset_layout` 恢复默认几何；几何覆盖使用实例键（`widget#instance:<uuid>` / monitor 键）并兼容旧 widget-id 覆盖，解决多工作区实例编辑串位。
- `src/background/widgets/aevora_engine/service.rs`：`ensure_signature` 首建 Signature 原生时钟布局，不覆盖已有或损坏的布局文件。
- `src/background/native_ui/{clock.rs,host.rs,mod.rs}`：原生时钟扩展设置、日期格式/语言、颜色/字号/对齐等渲染；无旧时钟时采用 Signature 布局路径。
- `modules/aevoraComponents/index.tsx`：原生时钟与布局高级配置（位置/尺寸、启用、设置、导入导出、捕获布局、目录状态）。

### 4. 首启引导
- `components/WelcomeModal/{infra.tsx,index.module.css}`：3 步（布局预设 / 编辑说明 / 基础外观），支持跳过、上一步、下一步、完成、重新打开；`state/workspacePresets.ts` 根据开始菜单应用发现默认工作区入口，或在极简方案中关闭可选组件。

### 5. 原生桌面右键与托盘
- `src/background/aevora_desktop.rs`：删除鼠标钩子、菜单宿主与模拟输入；保留编辑覆盖层自身右键布局菜单；重复启动保护；仅在 Aevora 桌面激活时允许编辑。
- `src/background/aevora_tray.rs`：托盘菜单提供切 Aevora/Windows 桌面、编辑桌面（激活时）、添加组件（打开 `/components#component-library`）、Aevora 设置、退出。
- `modules/aevora/Interaction.tsx`：文案更新为 Explorer 原生菜单说明。

### 6. 设置 QA 集成（来自 settings-qa / fbabb57a6 及前序提交）
- 快捷键：`modules/shortcuts/{application.ts,infrastructure.tsx,chord.ts,chord.test.ts}`、`libs/core/src/state/settings/{shortcuts.rs,shortcut_registration.rs}`、`src/background/cli/shortcuts.rs`：串行快捷键编辑、修饰键顺序/别名冲突检测、常见 Windows 组合保护、清除/恢复默认/重复冲突作用域、暂停仅保留恢复键、失败恢复标志。
- 状态持久化：`state/mod.ts` 保存失败回读与重试、重启提示差异跟踪；`modules/resources/Widget/application.ts` 重置组件类型时保留 `$instances`/`$shortcuts`。
- 补丁语义：`components/navigation/index.tsx` 别名映射、`Components.tsx` 跨页链接/锚点/工作区入口、`aevora.module.css` 工作区开关选择器修复、`state/appearance.ts` 串行写回。

### 7. 顶部栏/快捷面板重构（协作接入）
- `docs/aevora-popover-refactor.md` 为并行重构交接记录；本轮统一提交包含其停点成果。
- 后端：`aevora_quick_settings.rs` 共享读写、`aevora_appearance.rs` 面板预设字段、`widgets/mod.rs` `EXCLUSIVE_POPUPS` 单面板互斥、`state/mod.rs` toolbar 变更事件、`commands.rs`/`tauri_handlers.rs` 新命令及权限边界测试。
- 共享前端：`libs/ui/popover/quickConfig.ts`（v1→v2 迁移/去重/排序）、`libs/ui/svelte/utils/popupLifecycle.ts`、`libs/ui/svelte/popover/{Toggle,Slider,EmptyState}.svelte`、`themes/default/shared/popover.scss`。
- 弹出面板：快捷控制中心（`WifiCard`/`BluetoothCard`/`QuickToggle`/亮度与电池二级视图等）、通知分组、媒体播放器/进度/音量/设备、网络/蓝牙/键盘/托盘/日历统一重排；旧 `RadioButtons/SystemLinks/MusicDetail` 暂保留未删。
- 设置中心接入：`Appearance → PanelSection` 三预设/透明度/模糊/密度；`Interaction → QuickControlsSection` 快捷功能与状态栏入口显隐/排序；`Components → MediaSettingsSection` 媒体高级设置；支持 `/interaction#quick-controls` 与 `/components#media-settings` 锚点定位。

## 三、验证记录

### 自动化测试
- `npm test`：通过（前端 171 项 + `@seelen-ui/lib` 38 项；含快捷键 chord、持久化、实例重置、快捷配置迁移、通知分组、媒体模型等）。
- `npm run type-check`：通过（tsc + svelte-check + lib）。
- `npx oxlint --deny-warnings`：通过。
- 新增设置相关 Node 测试：`scripts/native-desktop.test.mjs`（3）、`scripts/settings-persistence.test.mjs`（6）、`scripts/settings-widget-reset.test.mjs`（2）、`src/ui/react/settings/modules/shortcuts/chord.test.ts`（4），共 15 项通过。
- `node scripts/settings-appearance-probe.mjs .`：通过（首个写入失败后保留后续媒体草稿、Dock/主题回退到已确认值）。
- 定向 Rust 测试（本轮及协作终端）：`cargo test --offline --locked -p seelen-ui --bin aevora --features custom-protocol,fliex-local aevora_` 38 项通过（含外观 bootstrap、原生时钟解析、Signature 布局、桌面吸附/几何、托盘桌面切换等）；协作终端随后运行的 `aevora_appearance::tests` 5 项、`aevora_quick_settings::tests` 1 项、`tauri_handlers::tests` 2 项通过；最终 Release 编译通过。
- 协作终端定向 Rust 测试：`aevora_appearance::tests` 5 项、`aevora_quick_settings::tests` 1 项、`tauri_handlers::tests` 2 项通过；本轮最终提交前在 Release 构建阶段继续核对 Rust 编译。
- Rust 全量 `cargo test`：262 passed / 4 failed / 1 ignored；4 项失败均为既有 `utils::lock_free::traced_mutex::tests` 的 panic/poison 相关测试，与本次改动路径无关（未修改该模块），其余（含新增/集成测试）通过。
- Bash/Node 浏览器隔离验证（Orca 内置 Chromium，mock Tauri IPC）：6 个设置页面、亮/暗主题切换、强调色切换、onboarding 3 步与完成写入、组件库/媒体设置锚点定位、交互页原生右键说明、工作区管理面板、控制面板外观与快捷控制区均已实际加载检查；修复了组件行动作换行、信息行 SVG 撑满、工作区开关拉伸、组件页直接加载 Slider 焦点异常、HashRouter 二级 hash 路由异常，并更新了 mock 的 Tauri 版本/插件元数据以匹配真实返回值。

### 构建
- `npm run build:ui -- --production`：通过；`node build-custom.mjs` 与静态 widget 构建通过（`notes/todo/calendar/performance/focus/workspace`），最终 `dist/` 已同步 custom bundle 与翻译。
- Release 原生构建：通过。`powershell -NoProfile -ExecutionPolicy Bypass -File .\fliex\build.ps1 -SkipUi` 于 2026-12-29 12:39:53 完成（`aevora` 36m15s、`sluhk` 2m34s）；产物已更新：`target/release/aevora.exe`（12:37:15，52,978,176 bytes）、`aevora-cli.exe`、`aevora-service.exe`、`aevora_hook.dll`（12:39:53）。本轮按协调要求未执行 NSIS 打包/部署，也未刷新 `SHA256SUMS` 打包清单。
- 说明：首次构建曾因并行重构编辑冲突被主动中止；停点后在无并发编辑的共享源码上重新运行并成功。

### 性能基线（仅运行中旧版，未替换）
- 本机运行中旧版 `D:\Software\Aevora Desktop\aevora.exe` 采样写入 `target/aevora-baseline-20261229.csv`（2 个采样点，约 27 秒）：进程树 13 个进程（11 个 WebView 进程），私有内存平均约 716.7 MB，工作集平均约 1205.9 MB，CPU 约 0.28–0.49%。新版部署后对比数据待实机验证。

## 四、未完成/待实机验证

- **未部署/未重启**：遵循最新协作约束（不替换运行版、不重启、不改用户桌面/系统配置），本轮未替换 `D:\Software\Aevora Desktop` 运行实例；新版仅源码、隔离 UI 构建/测试与最终 Release 二进制产物（`target/release/`，未打包/未部署）。
- 原生托盘菜单（编辑桌面/添加组件/设置/切换桌面）真实点击与 Esc/外部点击行为尚未在运行版实测；原生右键已通过源码防回归测试但真实 Explorer 菜单交互、图标/快捷方式/空白区域、排序刷新/新建粘贴等待实机确认。
- 原生时钟 Direct2D 实际绘制、多显示器/混合 DPI（100%/125%/150%/175%/200%）、双屏工作区定位与拖拽缩放待真实桌面验证。
- Windows 原生贴靠/拖拽/最大化/跨屏与快捷键释放的真实环境验证待 QA；`@seelen/window-manager` 默认关闭，系统原生设置入口只打开系统设置，不修改系统开关。
- 快速设置/通知/媒体等顶部面板并行重构由协作终端完成，最终提交包含其停点状态；其真实托盘 IPC、音量/亮度/网络/蓝牙操作与多 DPI 验收仍需实机回归。
- 第三方扩展/真实服务读写（导入导出对话框、真实自启动、真实壁纸切换、快捷键 OS 注册）部分仅经过 mock/单元测试，需真实账户验证。

## 五、提交与回滚

- 基线：`9bf023bd2`；本轮集成提交 hash 待回填到本节顶部。
- 回滚：保留基线分支可 `git revert <commit>`；运行版未改动，不存在部署回滚。

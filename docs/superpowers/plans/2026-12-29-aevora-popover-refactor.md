# Aevora 顶部状态栏与快捷面板重构实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改变 Aevora 轻量化定位的前提下，把顶部状态栏右侧全部弹出面板统一为一套玻璃主题、组件、交互与持久化规范，并修复媒体/通知/快捷控制的真实状态问题。

**Architecture:** 复用现有 `aevora_appearance.rs` 全局外观通道输出 `--aevora-panel-*` 设计变量；新增共享 Svelte popover 组件与共享 SCSS；所有 popup 使用统一生命周期（Esc/点击外部/单面板互斥/可见性事件）；快捷控制配置升级为 v2 并通过后端命令与设置中心共享同一份 JSON；媒体、通知、网络、蓝牙、键盘、托盘面板改用同一套视觉与状态模型。

**Tech Stack:** Svelte 5 runes, React settings, Rust/Tauri 2, SCSS, TypeScript, `tsx --test`.

**Spec:** 用户消息《Aevora 顶部状态栏与快捷控制面板全局重构专项》及效果图。仓库内交接记录见 `docs/aevora-popover-refactor.md`。

## Global Constraints

- 不覆盖 `source/` 现有未提交的前序设置/桌面/Dock 改动。
- 默认深色玻璃、低饱和红色强调、无大面积亮蓝/红色背景/发光/装饰渐变。
- 面板宽 320–360px，外圆角 16–20px，内圆角 10–12px，内边距 12–16px；不写死高度，按内容自动调整。
- 所有系统状态必须来自真实 Windows API/事件；不可用能力显示原因与原生入口，不造假数据。
- 面板关闭后停止扫描、计时与监听；不新增常驻窗口/WebView。
- 真实运行与测试前不得标记完成；未验证项写入交接文档。
- 不未经协调部署或重启用户正在运行的 Aevora 运行时。

## Review Focus

- 无通知时面板必须收缩且隐藏全部清除按钮，不能保留 200px 空态。
- 直播/未知时长媒体不能显示 `-1:-1`，不能提供无效拖动。
- 快速点击两个状态栏入口只能保留一个主面板；再次点击同一入口关闭。
- 无电池、无亮度能力、Wi-Fi/蓝牙适配器缺失时必须显示真实降级而不是虚假开关。
- 主题/透明度/模糊/密度修改必须即时作用于所有 popup，重启后保留。

---

### Task 1: 共享面板主题与持久化字段

**Files:**
- Modify: `src/background/aevora_appearance.rs`
- Modify: `src/ui/react/settings/state/appearance.ts`
- Create: `src/static/themes/default/shared/popover.scss`
- Modify: `src/static/themes/default/shared/index.scss`
- Create: `src/ui/react/settings/modules/aevora/PanelSection.tsx`
- Modify: `src/ui/react/settings/modules/aevora/Appearance.tsx`
- Test: `src/background/aevora_appearance.rs` unit tests; `src/ui/react/settings/state/appearance.test.ts`

**Interfaces:**
- `AppearanceSettings` 新增 `panelPreset: "glass-dark" | "glass-light" | "minimal-flat"`、`panelOpacity: number (40..100)`、`panelBlur: number (0..40)`、`density: "compact" | "standard"`。
- `applyLocalAppearance(settings)` 与 Rust `bootstrap_script_for(settings)` 输出相同 `--aevora-panel-*` 变量、`data-aevora-panel-preset`、`data-aevora-density`。
- 兼容旧 `aevora-appearance.json`（缺失字段取默认值）。

- [ ] 写失败测试：默认值、非法值钳制、bootstrap 含新变量、旧 JSON 迁移。
- [ ] 扩展 Rust 结构与 patch 校验，并在 bootstrap 中计算 3 种预设的 CSS 变量。
- [ ] 扩展前端类型、默认值、本地预览逻辑。
- [ ] 新增共享 popover.scss 设计变量与通用 `.aevora-*` 组件类。
- [ ] 在 Appearance 页加入三预设卡片、透明度/模糊滑块、密度选择。
- [ ] 运行 Rust 单元测试 + 前端类型检查。

### Task 2: 共享 Popover 生命周期与单面板互斥

**Files:**
- Create: `libs/ui/svelte/utils/popupLifecycle.ts`
- Modify: `src/ui/svelte/{quick-settings,network-popup,bluetooth-popup,media-popup,notifications,calendar-popup,keyboard-selector,system-tray,user-menu,power-menu}/index.ts`
- Modify: `src/background/widgets/mod.rs`
- Modify: `src/ui/svelte/fancy-toolbar/components/Item.svelte`
- Test: `libs/core/src/state/widget/positioning.test.ts` / new backend test for exclusive list.

**Interfaces:**
- `bindPopupLifecycle(widget, options?: { onClose?: () => void; closeOnHideDelayMs?: number })` 注册 Esc、可见性广播 `aevora://popup-visibility`，返回 cleanup。
- Rust `trigger_widget_inner` 在触发主面板前 dismiss 其他主面板（白名单常量）。

- [ ] 抽离重复 Esc/closeOnHide 初始化。
- [ ] 后端增加主 popup 互斥白名单，跳过当前 widget。
- [ ] 工具栏 Item 监听可见性事件，为对应入口加克制的激活样式。
- [ ] 运行相关前端/后端单元测试。

### Task 3: 快捷控制中心重构

**Files:**
- Modify: `src/ui/svelte/quick-settings/configModel.ts`、`config.svelte.ts`、`app.svelte`、`state.svelte.ts`
- Modify: `src/ui/svelte/quick-settings/components/*.svelte`
- Modify: `src/static/themes/default/styles/quick-settings.scss`
- Create: `src/ui/svelte/quick-settings/quickItems.ts`（可测试的配置模型/降级判断）
- Test: `src/ui/svelte/quick-settings/*.test.ts`

**Interfaces:**
- v2 配置：`version: 2`, `items: Array<{ id: QuickItemId; enabled: boolean }>`；兼容 v1 的 `order/enabled` 五个 section。
- 默认可见：wifi、bluetooth、darkMode、dnd、brightness、volume、battery；可选：airplane、hotspot、hdr。
- 主面板卡片区分“主切换区”和独立“详情入口”。

- [ ] 写配置迁移/排序/降级测试。
- [ ] 实现主卡片、紧凑开关、统一滑块、紧凑电池行与二级视图（亮度/电池）。
- [ ] Wi-Fi/蓝牙详情直接打开已有对应面板并关闭控制中心。
- [ ] 移除重复系统链接卡片与重复数值；错误/加载/空态统一。
- [ ] 运行配置测试与组件相关测试。

### Task 4: 通知中心重构

**Files:**
- Modify: `src/ui/svelte/notifications/app.svelte`、`state.svelte.ts`、`components/Notification.svelte`
- Create: `src/ui/svelte/notifications/grouping.ts`
- Modify: `src/static/themes/default/styles/notifications.scss`
- Test: `src/ui/svelte/notifications/grouping.test.ts`

**Interfaces:**
- 按 `appUmid`（无则 appName）分组；同应用多条折叠，可展开；单条可删除。
- DND 使用 `GetNotificationsMode`/`SetNotificationsMode`，失败显示错误。
- 空列表高度收缩、隐藏全部清除；达到上限才滚动。

- [ ] 写分组/空态/清除可见性测试。
- [ ] 重写布局与分组组件，保留真实激活/输入/操作能力。
- [ ] 统一空态、错误态、加载态。
- [ ] 运行测试。

### Task 5: 声音与媒体面板重构

**Files:**
- Modify: `src/ui/svelte/media-popup/app.svelte`、`state.svelte.ts`
- Rewrite: `components/MainView.svelte`、`MediaPlayer.svelte`、`MediaProgress.svelte`、`VolumeControl.svelte`、`DeviceView.svelte`
- Remove/迁移: `MusicDetail.svelte` 中高级配置改为设置入口（保留 `libs/ui/music/*` 能力）
- Modify: `src/static/themes/default/styles/media-popup.scss`
- Test: `src/ui/svelte/media-popup/mediaModel.test.ts`（新增可测试纯函数）

**Interfaces:**
- 无 session 时隐藏媒体区；单主播放器 + 简单会话切换；封面 48–56px，缺封面用应用图标。
- 时长无效（`end <= start` 或非有限）隐藏时间与进度条；仅真实 `availableControls.seek` 时可拖动。
- 输出设备列表/切换、音量、静音共享真实 `MediaDevices` 事件；高级媒体配置只给设置入口。

- [ ] 写媒体选择/时长/控制能力纯函数测试。
- [ ] 重写主视图、进度、传输控制、音量/设备二级视图。
- [ ] 移除硬编码渐变/重复播放器/巨型卡片；统一主题变量。
- [ ] 运行测试。

### Task 6: 网络、蓝牙、键盘、托盘等弹出面板统一

**Files:**
- Modify: `src/ui/svelte/network-popup/app.svelte` + components/styles
- Modify: `src/ui/svelte/bluetooth-popup/app.svelte` + components/styles
- Modify: `src/ui/svelte/keyboard-selector/app.svelte` + style
- Modify: `src/ui/svelte/system-tray/app.svelte` + `TrayEntry.svelte`
- Modify: `src/ui/svelte/calendar-popup/app.svelte` + style
- Modify: `src/static/themes/default/styles/{network-popup,bluetooth-popup,keyboard-selector,tray-menu,calendar-popup}.scss`

- [ ] 用共享 PanelHeader / 列表行 / 空态 / 错误态 / 开关/按钮规范重排。
- [ ] 保持 Wi-Fi/蓝牙扫描仅在可见期间运行；连接/配对/错误反馈真实保留。
- [ ] 统一宽度、圆角、字体、图标尺寸、hover/active/focus。
- [ ] 运行现有 networkGroups/scanLifecycle 等测试。

### Task 7: 设置中心整合与配置共享

**Files:**
- Create: `src/background/aevora_quick_settings.rs`（或并入 `aevora_system.rs`）
- Modify: `libs/core/src/handlers/commands.rs`、`src/background/tauri_handlers.rs`
- Modify: `src/ui/react/settings/modules/aevora/Interaction.tsx`
- Create: `src/ui/react/settings/modules/aevora/QuickControlsSection.tsx`
- Modify: `src/ui/react/settings/state/*`
- Test: backend unit tests; settings persistence tests.

**Interfaces:**
- `aevora_quick_settings_get() -> String`、`aevora_quick_settings_set(content: String)` 读写 `data/seelen-quick-settings/quick-settings.json`，校验 JSON/大小，保留旧文件兼容。
- 交互 → 快捷控制：快捷功能显隐/排序；状态栏入口显隐/排序（读写现有 toolbar state）。
- 面板设置入口通过 `TriggerWidget` 传 `route` 定位到 `/appearance` 或 `/interaction`。

- [ ] 写后端读写/校验测试。
- [ ] 快捷中心改为调用共享命令，旧配置迁移。
- [ ] 设置中心加入快捷控制分组，实时预览、自动保存、恢复默认。
- [ ] 更新 i18n zh/en 文案。
- [ ] 运行测试与类型检查。

### Task 8: 构建、回归与交接

- [ ] 运行 `npm test`（或受影响子集 + 全量）、`npm run type-check`、`cargo test` 受影响 crate。
- [ ] 构建前端并检查资源复制；与 QA 协调后再构建/部署运行时。
- [ ] 真实交互验收：面板互斥、Esc/外部点击、Wi-Fi/蓝牙/音量/亮度/电池/通知/媒体、主题实时生效与重启恢复、多 DPI/多屏（若环境允许）。
- [ ] 记录性能对比、系统限制、剩余任务到 `docs/aevora-popover-refactor.md`。

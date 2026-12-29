# Aevora 顶部状态栏与快捷面板重构交接（2026-12-29）

## 1. 当前状态

- 工作区：`D:\Software\Aevora\source`
- 分支：`aevora/refactor-20261228`，基线 `9bf023bd2`
- 工作区仍包含前序未提交改动（外观/设置/桌面/Dock/原生右键集成等），本轮改动尚未提交。
- 本轮已完成代码实现与静态/单元验证，**尚未部署、未重启当前运行中的 Aevora、未做真实桌面截图与性能复测**。根据与 term_49d154f6 / QA lead 的协调，构建、统一提交、部署和运行态回归由后续协调流程执行。
- 未触碰 term_49d154f6 负责的 `aevora_desktop.rs`、`aevora_tray.rs`、`cli/shortcuts.rs` 等文件；在 `aevora_appearance.rs`、`state/appearance.ts`、`Appearance.tsx`、`aevora.module.css`、`Interaction.tsx`、`Components.tsx` 中保留了其已有全局主题/灰阶/强调色/字体/动效/串行写回队列与设置入口改动，仅做增量扩展。

## 2. 本轮根因与设计决策

### 根因

1. 各弹出面板（快捷控制、通知、媒体、网络、蓝牙、键盘、托盘、日历）各自维护一套宽度、圆角、背景、按钮、滑块与空态样式，媒体面板甚至硬编码深色渐变与固定卡片。
2. 快捷控制中心只有五个 section 的粗粒度开关/排序，无法单独显示/隐藏 Wi-Fi、蓝牙、勿扰、亮度、音量、电池等具体功能，也没有 Wi-Fi/蓝牙详情入口。
3. 通知中心固定空态高度、始终显示“全部清除”、未按应用归组；勿扰状态虽有真实 API，但 UI 与快捷中心没有共享统一入口。
4. 媒体面板把播放器、歌词、LRC、锁定/默认播放器配置、输入/输出设备、混音器全部堆在主视图；空会话仍显示空播放器，未知时长可能产生 `-1:-1` 与无效拖动，重复会话未去重。
5. 主弹窗之间没有后端互斥，依赖焦点丢失被动关闭；工具栏入口没有“当前面板已打开”反馈。
6. 快捷中心配置只在快捷面板自己的 WebView 内通过 `ReadFile/WriteFile` 读写，设置中心无法共享同一份配置。

### 设计决策

- **统一设计令牌**：扩展既有 `aevora-appearance.json` 通道，新增 `panelPreset`（`glass-dark` / `glass-light` / `minimal-flat`）、`panelOpacity`（40–100）、`panelBlur`（0–40）、`density`（`compact` / `standard`）。Rust bootstrap 与前端 `applyLocalAppearance` 同步输出 `--aevora-panel-*` 变量和 `data-aevora-panel-preset` / `data-aevora-density`，所有 popup 共用同一套变量与组件树，不为三种风格复制页面。
- **共享 popover 组件层**：`libs/ui/svelte/popover/` 提供 `Toggle`、`Slider`、`EmptyState`；`src/static/themes/default/shared/popover.scss` 提供面板根、标题、卡片、列表行、开关、滑块、空态、错误态、按钮、滚动区等公共类。
- **统一生命周期**：`libs/ui/svelte/utils/popupLifecycle.ts` 统一 Esc 关闭与可见性广播；`src/background/widgets/mod.rs` 的 `EXCLUSIVE_POPUPS` 在触发主面板前 dismiss 其他主面板；工具栏 `Item.svelte` 监听 `aevora://popup-visibility` 显示克制的激活态。
- **快捷配置 v2**：`libs/ui/popover/quickConfig.ts` 定义按 item 的 `items: [{id, enabled}]`，兼容旧 v1 的 section 配置并迁移；新增后端命令 `aevora_quick_settings_get/set` 读写同一份 `data/seelen-quick-settings/quick-settings.json`，快捷面板与设置中心共享。
- **媒体模型**：`src/ui/svelte/media-popup/mediaModel.ts` 负责会话去重、会话选择、时间线有效性判断与时间格式；高级媒体设置迁入设置中心 `组件 → 媒体高级设置`（`MediaSettingsSection.tsx`），弹出面板只保留封面、标题、作者/来源、传输控制、进度、输出设备、音量与设备二级视图。
- **通知模型**：`grouping.ts` 按 `appUmid`（缺失时 appName）分组；空态收缩并隐藏全部清除；同应用多条可展开/折叠。

## 3. 实际修改/新增文件

### 后端 Rust

- `src/background/aevora_appearance.rs`：新增 panel 预设/透明度/模糊/密度字段、校验、bootstrap CSS 变量、测试。
- `src/background/aevora_quick_settings.rs`（新增）：快捷配置读写、JSON/版本/大小校验、单元测试。
- `src/background/main.rs`：注册 `mod aevora_quick_settings;`。
- `src/background/tauri_handlers.rs`：外部 widget 拒绝新快捷配置命令的测试覆盖。
- `src/background/widgets/mod.rs`：`EXCLUSIVE_POPUPS` 与 `dismiss_other_popups`，触发主弹窗前关闭其他主弹窗。
- `src/background/state/mod.rs`：写入 toolbar state 后广播 `aevora://toolbar-items-changed`。
- `libs/core/src/handlers/commands.rs`：注册 `AevoraQuickSettingsGet/Set`。

### 共享前端/样式

- `libs/ui/popover/quickConfig.ts`（新增）：v2 配置、v1 迁移、排序/开关纯函数。
- `libs/ui/svelte/utils/popupLifecycle.ts`（新增）：Esc/可见性生命周期。
- `libs/ui/svelte/popover/Toggle.svelte`、`Slider.svelte`、`EmptyState.svelte`（新增）。
- `src/static/themes/default/shared/popover.scss`（新增）与 `shared/index.scss`：统一 popup 视觉与通用组件类，并兼容旧 `data-skin` 按钮。
- `src/static/themes/default/styles/quick-settings.scss`、`notifications.scss`、`media-popup.scss`、`network-popup.scss`、`bluetooth-popup.scss`、`keyboard-selector.scss`、`tray-menu.scss`、`calendar-popup.scss`：改用统一变量/圆角/间距/列表与状态样式。
- `src/ui/svelte/fancy-toolbar/styles/global.css`：顶栏玻璃材质与打开面板时的入口激活反馈。

### 快捷控制中心

- `src/ui/svelte/quick-settings/configModel.ts`：改为从共享模块导出。
- `src/ui/svelte/quick-settings/config.svelte.ts`：改用后端共享命令，v2 item 配置。
- `src/ui/svelte/quick-settings/state.svelte.ts`：新增 Wi-Fi 已连接 SSID（仅可见时单次扫描）、蓝牙已连接设备、网络适配器/在线状态、勿扰模式真实状态。
- `src/ui/svelte/quick-settings/app.svelte`：重写主视图、二级亮度/电池视图、自定义视图。
- `src/ui/svelte/quick-settings/components/WifiCard.svelte`、`BluetoothCard.svelte`、`QuickToggle.svelte`（新增/重写）；`BrightnessControl.svelte`、`MediaDevices.svelte`、`PowerStatus.svelte` 重写。
- 旧 `RadioButtons.svelte`、`SystemLinks.svelte` 已不再被引用（可后续删除）。

### 通知/媒体/其他弹出面板

- `src/ui/svelte/notifications/app.svelte`、`components/Notification.svelte`、`grouping.ts`（新增）、`grouping.test.ts`（新增）。
- `src/ui/svelte/media-popup/state.svelte.ts`、`mediaModel.ts`（新增）、`mediaModel.test.ts`（新增）、`app.svelte`、`components/MainView.svelte`、`MediaPlayer.svelte`、`MediaProgress.svelte`、`VolumeControl.svelte`、`DeviceView.svelte`。
- `src/ui/svelte/network-popup/app.svelte`：新增标题、设置入口、统一开关与错误处理。
- `src/ui/svelte/bluetooth-popup/app.svelte`：新增标题、设置入口、统一开关。
- `src/ui/svelte/keyboard-selector/app.svelte`、`system-tray/app.svelte`：统一标题、列表行、空态。
- 各 popup `index.ts`：改用 `bindPopupLifecycle`（quick-settings/network/bluetooth/media/notifications/calendar/keyboard/system-tray/user-menu）。
- 工具栏 `src/ui/svelte/fancy-toolbar/components/Item.svelte`、`state/items.svelte.ts`：入口激活反馈与 toolbar 状态实时同步。

### 设置中心

- `src/ui/react/settings/state/appearance.ts`、`modules/aevora/Appearance.tsx`、`PanelSection.tsx`（新增）、`aevora.module.css`：三种面板预设、透明度、模糊、密度设置与本地预览。
- `src/ui/react/settings/state/quickControls.ts`、`toolbarItems.ts`（新增）。
- `src/ui/react/settings/modules/aevora/QuickControlsSection.tsx`（新增）与 `Interaction.tsx`：`交互 → 快捷控制`，快捷功能显隐/排序、状态栏入口显隐/排序。
- `src/ui/react/settings/modules/aevora/MediaSettingsSection.tsx`（新增）与 `Components.tsx`：`组件 → 媒体高级设置`，默认播放器、锁定、来源、歌词模式、偏移、LRC 导入；并支持 `/components#media-settings` 与 `/interaction#quick-controls` 锚点定位。

### 文档

- `docs/superpowers/plans/2026-12-29-aevora-popover-refactor.md`（新增实施计划）
- `docs/aevora-popover-refactor.md`（本交接文档）

## 4. 已完成功能

- 三种面板外观预设（玻璃深色/玻璃浅色/极简平面）+ 透明度 + 模糊 + 密度；统一 `--aevora-panel-*` 变量，旧 `aevora-appearance.json` 自动补默认值。
- 全部主弹窗统一 Esc 关闭、可见性广播、后端单面板互斥；工具栏入口显示当前面板激活态。
- 快捷控制中心：
  - 默认 Wi-Fi/蓝牙主卡片 + 深色/勿扰紧凑按钮 + 亮度/音量滑块 + 紧凑电池行；
  - Wi-Fi/蓝牙主切换与独立详情入口，详情直接打开现有网络/蓝牙面板并关闭控制中心；
  - 亮度二级视图列出所有真实支持硬件亮度的显示器；无支持时给出原因与显示设置入口；
  - 电池二级视图显示真实电量/状态/当前有效电源模式（只读）并解释系统限制；
  - 可选热点/HDR/飞行模式设置；不支持的已启用功能明确显示不可用；
  - 快捷功能显隐与排序 v2 配置、v1 迁移、共享持久化；配置读取失败保留原文件并提示重试。
- 通知中心：
  - 无通知时紧凑空态、隐藏全部清除；
  - 按应用分组，同应用多条折叠/展开；单条清除与全部清除；
  - 勿扰使用真实 `GetNotificationsMode/SetNotificationsMode`，操作失败显示错误。
- 媒体/声音面板：
  - 无媒体会话隐藏整个播放器，仅保留声音与设备；
  - 单主播放器 + 多会话简单切换；重复会话去重；
  - 封面 52px，缺封面用应用图标；长标题截断并提供 title 查看完整名称；
  - 时间线无效/直播不显示时间与进度；seek 不支持时只显示只读进度；
  - 输出设备二级视图：输出/输入设备列表、输出默认切换（multimedia+console 回滚）、选中设备音量/静音、输出设备应用混音、Windows 声音设置入口；
  - 高级媒体配置全部移入设置中心并实时同步。
- 网络/蓝牙/键盘/托盘/日历弹出面板统一视觉与标题/空态/错误态；保留原有扫描生命周期与真实操作。
- 设置中心整合：`外观 → 控制面板外观`、`交互 → 快捷控制`、`组件 → 媒体高级设置`；快捷面板设置入口定位到 `/interaction#quick-controls`，媒体设置入口定位到 `/components#media-settings`。

## 5. 未完成 / 尚未验证

1. **真实运行态验收未执行**：未构建并部署新 Release、未重启运行中的 Aevora、未在真实桌面点击验收；因此不得将上述 UI 与系统联动标记为“运行验收通过”。
2. **性能对比未执行**：未测重构前后内存/CPU/GPU/面板打开速度/长时间稳定性；当前仅有静态设计与单元验证。
3. **系统接口限制**：
   - 飞行模式无稳定直接切换 API，当前作为可选“飞行模式设置”入口打开 Windows 原生设置，不伪造开关状态；
   - 电源模式 `GetPowerMode` 只读，无稳定第三方设置 API，电池二级视图只显示真实有效模式并打开 `ms-settings:powersleep`；
   - 亮度仅对返回真实 `brightness` 的显示器显示滑块，无 DDC/CI 时不显示虚假滑块；
   - 通知分组/激活/清除复用现有 Windows 通知数据源，未新建独立通知服务；
   - 蓝牙/网络设备操作仍依赖现有后端权限与系统能力，失败会在面板内显示错误。
4. **未在真实 DPI/多显示器环境验证**：面板宽度/高度、自动避屏、多显示器定位复用现有 popup 定位与 autoSize 机制，但本轮未做多屏/150% DPI 实机截图验收。
5. **未做旧 `RadioButtons.svelte` / `SystemLinks.svelte` / `MusicDetail.svelte` 删除**：已无引用，保留可减少误删风险，后续确认无外部引用后可清理。
6. **设置中心 toolbar 写入权限/实时同步未实机验证**：后端已广播 `aevora://toolbar-items-changed`，工具栏已监听；但 `StateWriteToolbarItems` 在设置窗口的 `ModifyConfiguration` 权限需在真实运行中确认。
7. **`libs/core/gen` 未重新生成**：新命令前端使用 raw invoke，未更新生成枚举；如后续希望类型化使用，需要运行 `npm run build:lib`（会跑 `cargo test --features gen-binds`）并检查生成文件差异。
8. **真实桌面回归**：Dock、壁纸、桌面编辑、原生右键菜单、媒体歌词胶囊、Workspaces 等未在本轮重新跑真实交互；仅确认前端全量测试与类型检查通过。

## 6. 已执行的验证与结果

- `npm run type-check`：通过（0 errors / 0 warnings）。
- `npm test`：通过（主工作区 171 项 + `@seelen-ui/lib` 38 项，全部 pass）。
- 新增/受影响纯逻辑测试：
  - `src/ui/svelte/quick-settings/configModel.test.ts`：v1→v2 迁移、v2 去重、拒绝损坏/未来版本；
  - `src/ui/svelte/notifications/grouping.test.ts`：分组与排序；
  - `src/ui/svelte/media-popup/mediaModel.test.ts`：去重、会话选择、未知时长/负数时间、时间格式。
- `npm run build:ui -- --production`：通过（React 2、Svelte 22、Vanilla 3 入口）。
- `node build-custom.mjs`：通过，并将 custom bundle 复制到 `dist/svelte/{weg,media-popup,context-menu,fancy-toolbar}`。
- `npx oxlint`（本轮新增/修改文件）：通过（无输出，exit 0）。
- Rust 定向测试（`--features custom-protocol,fliex-local`，`-j 2`）：
  - `aevora_appearance::tests`：5 passed；
  - `aevora_quick_settings::tests`：1 passed；
  - `tauri_handlers::tests`：2 passed。
- 未执行：Release 构建、NSIS 打包、安装/部署、真实桌面运行验收、性能采样、多屏/DPI 验收。

## 7. 已知风险与下一步执行顺序

1. **先做构建验证**：由 term_49d154f6 统一执行前端 type-check / oxlint / test / UI 构建与 Release 构建（本轮已跑过部分，但构建前请以最新工作区重跑一次）；确认 Rust 新命令生成与静态资源嵌入正常。
2. **部署前检查**：确认 `data/seelen-quick-settings/quick-settings.json` 旧文件迁移；确认 `aevora-appearance.json` 缺失新字段时默认值生效；确认运行版备份可回滚。
3. **真实桌面验收（按优先级）**：
   - 面板互斥：快速依次点击 Wi-Fi/蓝牙/媒体/通知/控制中心，确认只保留一个；再次点击同一入口关闭；Esc/点击外部关闭；工具栏入口激活态同步；
   - 快捷中心：Wi-Fi/蓝牙开关与详情、亮度多屏/不支持降级、音量与媒体设备同步、电池/电源模式真实值、勿扰真实状态；
   - 媒体：无会话隐藏、多会话切换、直播/未知时长、播放状态与进度、输出设备切换后 UI 更新；
   - 通知：空态收缩/隐藏清除、单条清除/全部清除、分组展开/折叠、DND 同步；
   - 设置：三预设切换实时生效、透明度/模糊/密度、重启恢复、恢复默认、快捷功能/状态栏入口排序、媒体高级设置定位；
   - 多显示器/DPI、面板反复开关、系统休眠恢复。
4. **性能采样**：在同一构建、相同桌面状态下记录重构前后进程树 WS/Private/CPU/GPU、面板打开耗时、空闲 5 分钟/长时间稳定性；不要用隐藏进程或清工作集伪造数据。
5. **清理与收尾**：确认无引用后删除旧组件；检查 `aevora://toolbar-items-changed` 监听释放；运行完整 Rust/前端回归并更新本文档的“已运行验收”结果。

## 8. 验收条件（尚未全部满足）

- [x] 统一 `--aevora-panel-*` 主题变量与三种预设。
- [x] 快捷控制 v2 配置与设置中心共享持久化。
- [x] 通知分组/空态/真实 DND 代码路径。
- [x] 媒体无会话隐藏、无效时长不显示错误进度、重复会话去重、高级配置迁移。
- [x] 主弹窗后端互斥与 Esc/可见性生命周期。
- [x] 前端类型检查、全量前端测试、UI 生产构建、定向 Rust 测试。
- [ ] Release 构建与真实桌面部署。
- [ ] 真实系统操作闭环验收（Wi-Fi/蓝牙/音量/亮度/电池/通知/媒体/主题/排序/重启恢复）。
- [ ] 多显示器/DPI/休眠恢复验收。
- [ ] 性能对比与长时间稳定性。
- [ ] 完整回归（Dock/壁纸/桌面编辑/原生右键/歌词胶囊等）。

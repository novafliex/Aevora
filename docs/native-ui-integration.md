# Aevora Phase 5 原生共享宿主与时钟迁移接入说明

- 日期：2026-12-21；状态：**Phase 5 初版实现（编译检查中/已通过见 §5；未部署正式 runtime）**
- 用户已批准方案 B（Rust 核心 + 共享原生渲染 + 按需 WebView 设置）；**未授权 C 类模块删除、共享数据目录迁移或未列明配置迁移**。Phase 5 不删除任何现有核心功能，Classic、`settings.json`、`state.yml`、`aevora-layouts.json` 的全部既有语义保留。
- 本会话负责：原生共享宿主 / 时钟迁移、现有 Windows 事件与 WebView 过渡集成、构建与整体回归；Codex 负责 `src/background/widgets/aevora_engine/`（registry、生命周期、布局持久化模型与测试）及 `docs/widget-engine-implementation.md`。本实现**不修改** `aevora_engine/` 与 `widgets/mod.rs`。

## 1. 模块与改动范围

| 路径 | 内容 |
| --- | --- |
| `src/background/native_ui/mod.rs` | 公共接入 API：`IMPLEMENTED_NATIVE_COMPONENTS`、`start`、`reconcile_from_store`、`reconcile`、`set_visibility`、`shutdown`、`native_clock_active`、`should_suppress_legacy_widget` |
| `src/background/native_ui/graphics.rs` | 进程内共享 D2D 工厂 / DirectWrite 工厂、文本格式创建、颜色解析与绘制辅助 |
| `src/background/native_ui/clock.rs` | `@aevora/clock` 实例与设置模型、从 active layout 提取启用实例、本地时间/日期格式化；含纯逻辑单测 |
| `src/background/native_ui/host.rs` | 专用 GUI 消息线程：控制窗口 + 时钟窗口、WTS 锁屏/解锁、D2D 绘制、按需重建/释放资源、`PostMessageW` 命令队列（无轮询、无新增 WinEventHook） |
| `src/background/main.rs` | 仅增加 `mod native_ui;` |
| `src/background/app.rs` | 仅增加 `crate::native_ui::start().log_error();` 启动调用（位于 `platform::start()` 之后） |
| `src/background/widgets/manager.rs` | WebView 过渡：`WIDGET_MANAGER::reconcile` 跳过/移除被原生时钟替代的 legacy `@local/fliex-clock` 部署；禁用原生时钟后自动恢复 legacy 部署 |
| `src/Cargo.toml` | Windows 依赖增加 `Win32_Graphics_Direct2D`、`Win32_Graphics_Direct2D_Common`、`Win32_Graphics_Dxgi_Common` 特性 |

未修改：`src/background/widgets/mod.rs`（保留其他会话的 `aevora_engine` 声明）、`src/background/widgets/aevora_engine/**`、`aevora_engine_service`、正式 `runtime/`、`release/` 与用户配置。

## 2. 与 Widget Engine 的接入接口（提案，Codex 确认后接线）

```rust
// 能力声明：传给 LayoutService::apply 的 implemented_native
pub const IMPLEMENTED_NATIVE_COMPONENTS: &[&str] = &["@aevora/clock"];

// 引擎布局变更后调用（仅读 document，不写布局/设置/状态文件）
pub fn reconcile(document: &LayoutDocument) -> Result<()>;
// 启动时从 AEVORA_LAYOUTS 读取一次（NotInitialized 时不写文件、不清 legacy）
pub fn reconcile_from_store() -> Result<()>;
// Performance Manager / 可见性状态转发
pub fn set_visibility(visibility: Visibility) -> Result<()>;
// WebView 过渡查询（WidgetManager 使用；Codex 无需直接调用）
pub fn native_clock_active() -> bool;
pub fn should_suppress_legacy_widget(widget_id: &str) -> bool;
pub fn shutdown();
```

- **引擎需要接入的点（`aevora_engine_service::LayoutService`）**：
  1. `initialize_classic(...)` 成功（无论新建还是已有文件）后调用 `crate::native_ui::reconcile(&document).log_error();`
  2. `apply(expected_revision, operation, implemented_native)` 成功写入后调用 `crate::native_ui::reconcile(&document).log_error();`；建议把 `implemented_native` 传入 `crate::native_ui::IMPLEMENTED_NATIVE_COMPONENTS`。
  3. 设置页/DIY 命令如调用 `set_visibility`，直接转发对应 `Visibility`；若暂未接入，宿主默认 `Visible` 并在 WTS 锁屏时暂停。
- 未接线前的行为：`native_ui::start()` 启动宿主线程后在启动时 `reconcile_from_store()` 一次；若 `aevora-layouts.json` 不存在（当前用户默认无该文件）则不创建任何窗口、不写文件、不改动 legacy 桌面；布局变更需 Codex 接线或显式调用 `reconcile` 才会即时生效（宿主不轮询文件）。
- 锁顺序/并发：`reconcile` 只读 `LayoutDocument` 克隆后把命令放入队列并 `PostMessageW`，不跨 GUI 等待、不跨 `.await`/不持引擎锁调用窗口；宿主代码不写入 `AEVORA_LAYOUTS`、`settings.json`、`state.yml`。

## 3. 原生时钟 `@aevora/clock`（Classic 外观迁移）

- **默认禁用**：新组件注册在引擎目录中，但只有用户在 active layout 中显式添加并 `enabled: true` 才由原生宿主渲染；`disabled`/不存在 → 0 窗口/线程/定时器（宿主线程本身常驻，所有原生组件共享）。
- **Classic 语义**：透明壁纸直出（无深色卡片）、`Segoe UI Variable Display` 字重 720（时间）/400（日期），默认 86px/20px（逻辑像素，96 DPI 基准，对应现有 Classic CSS 的 86/20），时间后跟红色 `#ed2638` 2px 竖线与日期行（en-GB 风格 “Monday, 21 December 2026”）；默认颜色 `#faf8f5`，与现有 CSS 的 Classic clock 保持一致。正式不使用 Phase 3 P0 的深色卡片原型视觉。
- **支持 `LayoutInstance.settings`（可选，缺省即 Classic 默认）**：`showSeconds`（false）、`showDate`（true）、`use24Hour`（true）、`timeSize`（86）、`dateSize`（20）、`timeColor`/`dateColor`/`accentColor`（`#RRGGBB[AA]`）。未知字段忽略（保留兼容）。
- **布局/窗口**：取 active layout 中 `@aevora/clock` 启用实例的 `rect`（按 96 DPI 逻辑像素 → 系统/窗口 DPI 换算像素），创建 `WS_POPUP + WS_EX_LAYERED | TOOLWINDOW | NOACTIVATE | TOPMOST | TRANSPARENT` 点击穿透窗；同一实例 ID 设置/位置变化时在原窗口重绘/调整，不重复创建。
- **计划**：分钟边界（或 `showSeconds` 时秒边界）对齐 `SetTimer`；仅在可见时存在定时器；`Hidden/FullyOccluded/Fullscreen/Locked/Suspended` 或 WTS 锁屏时隐藏窗口、停定时器并释放 render target（再次可见按需重建）；`WM_DPICHANGED` 重建资源并按建议尺寸调整；`WM_DISPLAYCHANGE` 触发重绘/可见性刷新；未新增 WinEventHook，会话状态复用现有 `platform::session` 并注册 WTS session notification（仅锁屏/解锁消息）。

## 4. WebView 过渡（保留 legacy 与回退）

- 现有 `@local/fliex-clock` WebView 组件、`settings.json` 中 `byWidget.@local/fliex-clock.enabled=true`、桌面上现有 `fliex-clock` 配置/状态全部保留。
- 当 active layout 中存在启用的 `@aevora/clock` 时：`native_clock_active()` 为真，`WidgetManager::reconcile` 跳过并移除 `@local/fliex-clock` 的 WebView 部署；`WidgetWebview` 的 `Drop` 会销毁该 WebView 窗口（释放其 renderer），但**不删除**用户配置/状态。原生时钟被禁用/移除后，`reconcile` 会把标志置回 false 并触发 `WidgetManager::reconcile`，legacy WebView 时钟按原配置恢复。
- 两者不会同时显示；原生时钟启用/切换只能由用户通过布局/设置显式操作，启动时不会自动把新组件加入或启用，也不会自动迁移/重写 `settings.json`/`state.yml`。

## 5. 验证状态与未验证项

已验证：
- `cargo check --offline --locked -j 1 -p seelen-ui`：**通过**（0 errors；日志 `backup/v3/native-ui-check.log`；警告包括本模块暂未接入的公开 API dead_code、既有 engine 未接线 dead_code、`WebviewArgs.unstable` 等）。
- 纯逻辑单测：`cargo test --offline --locked -j 1 -p seelen-ui native_ui` **14/14 通过**（`backup/v3/native-ui-test-final.log`），覆盖 clock 设置/格式化/实例提取、lifecycle_host 创建-隐藏-Show/Destroy-ack/陈旧 generation/失败不重试风暴/隐藏回收恢复、`legacy_suppression_only_applies_to_active_native_clock`、`reconcile_document_without_native_clock_keeps_legacy_active`、`host_start_is_idempotent_and_reconcile_is_safe_without_layout`、`host_frame_toggles_between_legacy_and_native_clock_via_engine_effects`、`host_effect_protocol_requires_ack_before_destroy_completes`。单测模式下不启动真实 Win32 消息线程、不触碰 `SEELEN_COMMON`/`WIDGET_MANAGER`（缺 Tauri AppHandle），以独立临时路径与纯协议模型验证；真实窗口/线程仍需运行版验收。

未验证 / 已知限制（不得当作已完成验收）：
- **未构建 release、未部署、未在真实运行版上实机运行**：正式 PID 35984 / `7d17138` 保持不变；当前桌面处于 Windows 锁屏（外部原因），未做视觉/交互实机验收。
- **视觉等价未验证**：当前使用 `WS_EX_LAYERED` 色键（纯黑透明）+ 255 alpha 的 D2D HwndRenderTarget，文字抗锯齿边缘在亮壁纸下可能与 WebView 有差异；未实现 DirectComposition 逐像素 alpha / 亚克力；未做与现有 `fliex-clock` 的截图/像素对比；现有 JS 会按壁纸亮度切换浅/深色文字（`.light`），原生时钟当前只使用配置/默认浅色文本，后续需补齐壁纸感知与视觉回归。
- **多显示器/分区/DPI 边界**：当前 rect 使用主屏坐标系，未消费 `Zone.monitors` 多显示器分配与工作区裁剪；仅实现 `WM_DPICHANGED` 建议矩形与单屏 DPI 缩放；100/125/150/200% 矩阵、多显示器热插拔、睡眠唤醒未测。
- **可见性状态未完整接线**：宿主已提供 `set_visibility` 和 WTS 锁屏/解锁暂停，但尚未接入 `PerformanceManager` 的 Fullscreen/Hidden/Suspended/GameMode 事件；完整可见性状态机与隐藏回收策略待 Phase 5/6 联调。
- **引擎实时接线未完成**：`LayoutService::initialize_classic/apply` 尚未调用 `native_ui::reconcile`（属于 Codex 独占文件，本会话未修改）；当前仅启动时 reconcile 一次。设置页/组件库启用 `@aevora/clock` 的 Tauri 命令与 UI 未实现。
- **布局默认实例**：未自动创建/启用 `@aevora/clock` 实例（新组件默认禁用）；现有 Classic 布局/用户配置未迁移、未修改。需要用户通过后续 UI 或显式确认的布局操作启用原生时钟后才会出现。
- **性能**：尚未对生产宿主（含 Tauri 主进程 + 全部现有 WebView）做「启用原生时钟并移除 legacy clock WebView」后的真实内存/CPU 采样；Phase 3 独立探针数据仅供参考，不能代替生产实测。
- **WebView 过渡细节**：移除 legacy 部署依赖 `WidgetWebview::drop` 销毁窗口；尚未在运行版实机验证切换期间无闪烁/焦点/触发问题，也未测试多实例/固定状态还原；翻译/设置页中的组件展示未接入。
- 未删除任何 C 类模块、未迁移共享数据目录、未改动当前用户配置；Wisp/Vitrine/PixelPerch 仅作为设计参考，未复制代码/未运行外部项目。

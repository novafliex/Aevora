# Aevora V3 任务梳理与阶段进度（持续开发追踪）

- 起始：2026-12-21；文档位置 `docs/aevora-v3-task-breakdown.md`；每次阶段推进更新本文件。
- 定位：**Personal First · Lightweight · Open Source · Design First**；在完整保留当前 Aevora 功能、默认桌面（`Aevora Classic — Official Default Layout`）与用户配置的前提下，分阶段降低常驻资源占用、建立轻量组件引擎并逐步新增生产力组件。
- 重要边界：正式运行版（`aevora/brand@7d17138`，`D:\Software\Aevora\runtime`）不在原型验证/用户确认前被替换；V3 工作全部在分支 `aevora/v3-lightweight`，本地提交不推送。
- **最近更新：2026-12-21 14:45 左右** — Phase 3 P0/P1/P2 + P3 File Shelf + 共享宿主首轮探针已完成并实测；Phase 4 讨论稿 `docs/architecture-comparison.md` 已纳入实测/源码精读/风险（待用户确认）；方案 A 仅 `cargo check` 通过，未构建/未部署/未做同功能独立运行测试，**所有优化收益标注未验证，正式 runtime 保留，不假定 150 MB 达标**。

---

## 一、Phase 0 保护现有成果 — 已完成（部分待补采）

| 项 | 状态 | 证据 |
|---|---|---|
| 检查 Git 工作区 | 完成 | 稳定分支干净（仅未跟踪 `dist-custom/`）；新建 `aevora/v3-lightweight` |
| 保存稳定版本 | 完成 | `runtime/` 318 项校验一致；`release/Aevora-Setup-2.8.13-x64.exe` |
| 保存桌面/组件/音乐/菜单/用户配置快照 | 完成 | `backup/v3/snapshots/`（10 张截图 + `settings.json` + `state.yml`）+ `docs/aevora-classic-layout-snapshot.md` |
| 设置页逐页截图/交互录屏 | **待补采**（未在开发中干扰正式桌面；验收窗口补） | 记录于 `aevora-classic-layout-snapshot.md` |
| 独立优化分支 & 回滚机制 | 完成 | `aevora/v3-lightweight`；`backup/v3/`；`backup/deploy-backup-20261221112312482` |

## 二、Phase 1 开源源码调研 — 基本完成（源码精读可继续补）

- 10 个候选仓库 GitHub API 验证 + 浅克隆到 `backup/v3/oss/`（Wisp、DesktopOrganizer、Vitrine、PixelPerch、Holdem、ZenDesktop、DeskCal、Flow Launcher、CopyQ、Maccy）+ 许可证/Commit/文件统计核对：**完成** → `docs/opensource-architecture-research-v3.md`。
- 关键风险发现：DesktopOrganizer **无 LICENSE**（禁止复制源码）；CopyQ GPL-3.0；Holdem 技术栈仍是 Tauri/WebView2，只借鉴原生拖放 API；Maccy 为 macOS Swift 不可直接使用。
- 原型源码精读已完成（提交 `6c4145d`）：Wisp/Vitrine/PixelPerch 固定 SHA 精读 → `docs/native-runtime-source-review.md`（均 MIT，只读、未复制代码、未构建/运行外部项目；已纳入 `docs/architecture-comparison.md` §5 与 `docs/architecture-v3.md`；不采纳通用线程/钩子/第二 Dock/QuickJS 默认常驻/多 timer 架构）。

## 三、Phase 2 资源与依赖审计 — 基本完成

| 项 | 状态 | 证据 |
|---|---|---|
| 真实性能基线（60s 详表 + 92.73s 已有样本） | 完成 | `docs/performance-baseline.md`、`backup/v3/v3-baseline-20261221-120606.csv`；**CPU 中位 0.15%**、**私有内存中位 572.1 MB**、稳态 12 进程、线程 403–409、GPU 0% |
| 进程/组件→WebView→资源占用地图 | 完成 | `docs/performance-baseline.md` §2–3：主进程 146 MB、WebView2 GPU 152 MB、Browser 43 MB、5 常驻 renderer 216 MB、Utility/Crashpad 22 MB、服务 3.7 MB |
| 组件生命周期审计 | 完成 | `docs/resource-lifecycle-audit.md`（A/B/C 分类、L1–L15 问题清单与处置） |
| WebView2 与 Chromium 参数审计 | 完成 | `docs/webview-process-analysis.md`（默认只 1 个 Browser 组 `gpu`；四类目录收敛为两类稳定目录；移除 `--process-per-site`；恢复后台 timer 节流） |
| 上游冗余功能审计 | 完成（裁剪待确认） | `docs/upstream-feature-audit.md`（A/B 保留，C 列候选裁剪清单，D 不做） |

### V3 已提交的源码优化（`aevora/v3-lightweight`）

| 提交 | 内容 | 风险 | 验证 |
|---|---|---|---|
| `fa79512` | 隐藏 widget 不再每 5s liveness ping；内存目标监听去掉 `Foregrounded`；Start Menu 懒初始化（`ensure_initialized`）；无鼠标订阅者时不广播；AppPreviews 隐藏/恢复窗口不 `PrintWindow`；`weg-preview` 默认静态快照模式隐藏立即释放 | 低–中 | `svelte-check` 0/0；TS 28/28；Rust `cargo check` 已通过（`6995922` 修复 start 懒加载静态块 E0401；`backup/v3/cargo-check-verify.log`）；**V3 release 未构建/未部署/无优化后实测** |
| `ad89d91` | WebView2 数据目录按 GPU 分 `gpu`/`no-gpu` 两类（移除 `*-unstable` 派生）；`unstable_optimizations` 不再传 `--process-per-site`；注释掉 `--disable-background-timer-throttling`/`--disable-backgrounding-occluded-windows`；新增 4 个 WebviewArgs 单元测试 | 低（profile 迁移风险中） | 同上；**旧 `gpu-unstable`/`no-gpu-unstable` 用户 localStorage（Dock 5 键、音乐偏好与本地歌词）丢失风险见 `architecture-comparison.md` §7，正式发布前须兼容/导出恢复并经用户确认** |
| `bcc0de8` / `6995922` | 修复 `tauri::Manager` 导入；修复 `StartMenuManager::ensure_initialized` 内嵌 static `Self::instance()` 导致的 E0401 编译错误 | 低 | `cargo check --offline --locked -j 1 -p seelen-ui`：0 errors / 3 warnings |

> 注意：以上改动**尚未构建/部署**，当前运行的仍是 `7d17138` 稳定版，V3 优化收益必须等下一次 V3 构建并在用户确认窗口采样后才能写“实测降低”；不用静态审计代替实测。方案 A 在能独立运行同功能测试前一律标注**未验证**，保留正式 runtime，不假定 ≤150 MB 达标。

## 四、Phase 3 架构原型验证 — 最小原型与首轮实测完成（未接入正式版）

- 设计与方案：`docs/native-rendering-prototype.md`；结果报告：`docs/native-prototype-results.md`、`docs/file-shelf-prototype-results.md`、`docs/v3-phase3-independent-review.md`。
- **P0 原生时钟、P1 原生 Tooltip、P2 最小原生 Dock、共享宿主首轮探针**：`source/prototypes/aevora-native-lab/`（独立 Cargo workspace；提交 `dd78cf7`、`517031b`、`9b6e1b6`；多窗口探针另提交）。实测（TERM 已核对）：P0 10 点/61.83s private median **39.755 MiB**；P1 可见 8 点/61.42s **35.195 MiB**、隐藏（未初始化 D2D）1.28 MiB；P2 10 点/61.86s **38.625 MiB**；共享宿主单进程单窗口（P0+P1+P2）62.33s/9 点 **45.77 MiB**，对比三独立进程 113.59 MiB 省约 60%；**多窗口共享宿主探针 `native-shared-windows`**：同进程三个独立分层窗口/各自 HwndRenderTarget（共享 D2D/DirectWrite 工厂/格式/图标源）64.96s/8 点 **45.90 MiB**（45.85–47.48，WS 71.19–72.16 MiB、6–8 线程、248–249 句柄），`--hide-tooltip` 28.11s/4 点 **44.14 MiB**（WS 59.86–60.06 MiB、243 句柄），说明窗口/render target 边际很小、共享工厂/格式/缓存与隐藏不建 render target 是关键。全部空闲 CPU≈0%、GPU 0。**P0 仅是技术证明，不是 Classic 视觉等价（正式保留壁纸直出时钟与原字重）；P2 的 item_specs 为示例路径且默认禁止 launch，不是真实启动/激活验收；动态窗口生命周期/DWM 预览/音频胶囊等未实现，不可当完整 Dock 对照；共享宿主探针仍非正式全组件宿主，未证明 150 MB 达标。**
- **P3 File Shelf**：`source/prototypes/file-shelf-lab/`（`b597661`/`2d3d687`/`e0f2ada`，本会话未改其路径）；5min/45 轮私有内存中位 **1.99 MiB**、CPU 中位 0%/max 0.0101%；50 次 OLE 回调通过，同窗口多文件真实鼠标拖放（Drag all → 目标区，Copy drop accepted，2 路径保留，`interactive-copy-accepted.png`）通过；**程序化 Shell 文件夹直接 Drop 超时，外部 Explorer/浏览器/Office 真实拖放未验证**；多组/快捷键/摇晃/DIY 未实现。
- 原型图/快照：`backup/v3/native-clock-snapshot.png`、`native-clock-crop.png`、`native-clock-visible.png`、`native-tooltip-snapshot.png`、`native-dock-snapshot.png`、`native-shared-host-snapshot.png`、`backup/v3/file-shelf-lab/native-shelf-final-window.png`、`interactive-copy-accepted.png`；采样 CSV 在 `backup/v3/native-*.csv` 与 `backup/v3/file-shelf-lab/file-shelf-5min.csv`。
- 未验证项：P0 跨分钟实机刷新/秒模式、P1 `Ctrl+Alt+T` 切换、P2 悬停/滚轮/点击真实输入（本轮桌面因外部原因锁屏，未尝试解锁）；多分层窗口共享宿主与隐藏释放；全功能视觉/交互/Dock 预览/媒体/箭头/右键；DPI/多显示器/睡眠唤醒/长测；P3 外部目标拖放与 Shell item array 兼容；设置页关闭后 WebView2 释放。

## 五、Phase 4 架构决策 — 讨论稿完成，待用户确认

- `docs/architecture-comparison.md` 已更新为 Phase 4 讨论稿：纳入 P0–P3/共享宿主实测、Wisp/Vitrine/PixelPerch 固定 SHA 源码精读边界、方案 B 估算 ~190–230 MB（不能宣称 ≤150 MB 达标）、推荐路线（方案 B + 单一共享原生宿主，保留方案 A 低风险优化作回退；C 仅在 B 落地后仍不足且用户确认时评估）、发布前置风险（`ad89d91` 旧 profile 迁移、`fa79512` cursor 内层 continue、P3 Shell Drop、共享宿主正式形态、方案 A 未实测）。
- 涉及正式渲染架构替换、模块删除/裁剪、配置迁移均须用户确认后再实施；当前不部署 V3、不改正式 runtime/配置。

## 六、Phase 5 核心架构重构 — 未开始（已做部分低风险优化）

- 已完成：WebView2 环境收敛、后台节流、隐藏不 ping、Start Menu 懒加载、预览隐藏不截图（均在 V3 分支）。
- 未完成：统一 Performance Manager/可见性状态机（Visible/PartiallyOccluded/FullyOccluded/Hidden/Fullscreen/Locked/Suspended）、C 类 widget 分级回收、裁剪 C 类上游模块、WebView2 常驻 renderer 数量削减（需要方案 B 迁移）。

## 七、Phase 6 DIY 组件系统 — 未开始

- 组件库（入口：设置/桌面右键/Dock 菜单/快捷键）、组件预览/添加/移除/启用/禁用/设置/资源占用说明、桌面编辑模式（拖动/尺寸/网格吸附/对齐线/锁定/多套布局/导入导出/恢复 Aevora Classic）、新增组件默认不显示；`state.yml` 布局版本字段与默认布局恢复。

## 八、Phase 7 新增生产力组件 — 未开始（按顺序）

| 优先级 | 组件 | 设计要点 |
|---|---|---|
| P1 | File Shelf 文件收集 | 原生 OLE 拖放（`IDropTarget`/`IDropSource`/`IDataObject`/`CF_HDROP`/`DoDragDrop` `DROPEFFECT_COPY`）；仅存文件引用不复制大文件；多组/固定/折叠/重命名/重启恢复；摇晃鼠标呼出可单独关闭且未启用不注册专属监听；失效引用标记；不常驻 WebView/不轮询文件 |
| P1 | Calendar 日历 | 本地数据模型/月历/今日/农历/节假日/本地日程/倒计时/提醒；事件/最近截止调度，无每秒扫描；未启用无专属后台任务 |
| P1 | Clipboard 剪贴板 | 复用现有 Rust 剪贴板模块（已基于 Windows 剪贴板更新事件）；文本/代码/链接/图片分类、搜索、固定、容量限制、自动清理、暂停、敏感保护；禁止高频轮询 |
| P1 | Recent Files 最近文件 | 利用系统 Jump List/MRU 或 Aevora 操作记录；默认不全盘扫描 |
| P1 | Quick Search 快捷搜索 | 应用/文件/文件夹/项目/AI 快捷入口；优先 Windows Search/现成轻量索引，不默认建全盘索引服务 |
| P2 | Quick Notes / Focus / Countdown / Downloads / Performance | 本地自动保存；可见才刷新；性能监控仅可见/主动开启时采样 |
| P3 | Weather / Storage / Network 等 | 用户确认后按需 |

## 九、Phase 8 最终验收 — 未开始（持续补齐）

- 性能标准与测试矩阵（冷启动 ≥5 次；默认空闲/QQ 音乐播放/多组件启用/全屏各 15 分钟；Dock 交互 5 分钟；多窗口预览 10 分钟；设置页开关 ≥30 次；File Shelf 拖放 ≥50 次；组件增删 ≥30 次；2 小时驻留；睡眠唤醒 ≥3 次；组件增量成本：默认 / +File Shelf / +Calendar / +Clipboard / +全部）→ `docs/performance-standard.md` + `functional-regression-report.md` + `visual-regression-report.md`。
- 目标：第一阶段 ≤250 MB、正式版 ≤150 MB、极致 50–100 MB；当前基线 572 MB，未达标，需按 Phase 4 决策推进混合原生架构。
- 仍未验证项：全屏游戏 A/B 帧率/帧时间、DPI 100/125/150/200%、多显示器、睡眠唤醒、Explorer 重启、锁屏、Win+D、微信/UU 窗口恢复、安装/卸载、配置迁移、翻译完整性；文档中不得把代码审查当实机验收。

## 十、最终交付物清单（对应 `docs/` 与仓库）

| 交付物 | 当前状态 |
|---|---|
| `docs/opensource-architecture-research-v3.md` | 已建（仓库核对完成，原型精读待补） |
| `docs/upstream-feature-audit.md` | 已建 |
| `docs/performance-baseline.md` | 已建 |
| `docs/resource-process-map.md` | 已建（`performance-baseline.md` §2–3 映射） |
| `docs/native-rendering-prototype.md` | 已建（设计/对照；P0–P3 结果见 `native-prototype-results.md` / `file-shelf-prototype-results.md`） |
| `docs/architecture-comparison.md` | 已建并更新为 Phase 4 讨论稿（实测/源码精读/风险；待用户确认） |
| `docs/architecture-v3.md` | 已建并更新当前状态/源码借鉴边界/profile 兼容前提 |
| `docs/widget-engine-design.md` | 已建 |
| `docs/file-shelf-design.md` | 已建 |
| `docs/performance-standard.md` | 已建 |
| `docs/performance-optimization-report.md` | **待建**（需 V3 二进制部署后实测；当前标注未验证） |
| `docs/functional-regression-report.md` | **待建** |
| `docs/visual-regression-report.md` | **待建** |
| 原始性能采样 CSV | 已有 `backup/v3/v3-baseline-20261221-120606.csv`、`backup/acceptance/aevora-final-idle-20261221.csv`、`backup/v3/native-*.csv`、`backup/v3/file-shelf-lab/file-shelf-5min.csv` |
| 原型代码 | **已建**：`source/prototypes/aevora-native-lab/`（P0/P1/P2 + shared host；`dd78cf7`/`517031b`/`9b6e1b6`）；`source/prototypes/file-shelf-lab/`（P3，`b597661`） |
| Git 提交记录 & 回滚说明 | 分支 `aevora/v3-lightweight`（`fa79512`/`ad89d91`/`bcc0de8`/`6995922`、`dd78cf7`、`517031b`、`9b6e1b6` 等）；稳定分支 `aevora/brand@7d17138` |
| 最终可运行稳定版本 | 当前运行 `release/Aevora-Setup-2.8.13-x64.exe` / `runtime/`（PID 35984）；V3 未构建/未部署 |

## 十一、下一步立即行动（按顺序，资源受限）

1. Phase 5 首要验证：在三个独立分层窗口共享宿主探针（45.90 MB / 隐藏 Tooltip 44.14 MB）基础上，实现全部组件、显示→隐藏后释放、设备丢失恢复、多显示器/DPI 与交互延迟并复测；该类探针只作可行性证据，不能宣称正式版 ≤150 MB。
2. 用户确认窗口内：先处理 `ad89d91` 旧 profile 兼容迁移方案（用户确认前不得正式发布）与 `fa79512` cursor 内层 `continue` 清理，再低优先级构建 V3 release 并在隔离/受控条件采样方案 A 同功能测试；无法独立运行同功能测试前保持“未验证”标注，保留正式 runtime。
3. 桌面解锁后补交互验收：P0 分钟刷新/秒模式、P1 `Ctrl+Alt+T` 隐藏/恢复、P2 悬停/滚轮/点击（默认禁止 launch，真实激活须用稳定 Dock state.yml 真实路径或测试探针且不改配置）。
4. P3：在受控前台环境验证 Explorer/浏览器/Office 真实拖放与 Shell 文件夹直接 Drop 超时问题，必要时采用 `CFSTR_SHELLIDLIST`/Shell item array；保持 COPY-only 与源文件不动。
5. Phase 4 架构对比/推荐方案报用户确认；确认前不迁移正式组件、不裁剪上游、不改配置/默认桌面；确认后再进入 Phase 5/6/7。

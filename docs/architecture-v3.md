# Aevora V3 最终架构设计（architecture-v3）

- 日期：2026-12-21；状态：**目标架构设计稿（Phase 4 待用户确认）**
- 定位：`Personal First · Lightweight · Open Source · Design First`；保留全部现有 Aevora 功能与默认桌面 `Aevora Classic — Official Default Layout`。

## 1. 总体分层

```
┌──────────────────────────────────────────────────────────────────────┐
│ Aevora Settings（按需 Tauri/WebView2，关闭销毁）                       │
│  设置、组件库管理、模块配置、布局导入导出 —— 不随桌面常驻               │
└───────────────▲──────────────────────────────────────────────────────┘
                │ IPC / events（单一 WebView2 环境，按需创建/释放）
┌───────────────┴──────────────────────────────────────────────────────┐
│ Aevora Core（Rust，单进程 seelen-ui.exe）                              │
│  · App Identity / Window Lifecycle / WinEvent 系统事件                  │
│  · Component Registry & Layout Manager（layouts.json / widgets）       │
│  · State & Settings（settings.json / state.yml 兼容扩展）               │
│  · Shared Caches（icons/thumbnails，容量上限 LRU）                     │
│  · Resource Scheduler（Performance Manager / Visibility State）         │
│  · Media Sessions / Previews（DWM） / Clipboard / StartMenu / Power ... │
│  · Error handling & recovery                                           │
└───────────────┬──────────────────────────────────────────────────────┘
                │ 内存内组件接口（同一进程/线程池，不每组件起进程）
┌───────────────▼──────────────────────────────────────────────────────┐
│ Aevora Native UI（Win32/Direct2D/DirectWrite/DirectComposition/DWM）  │
│  · Dock（Smart Dock 常驻渲染层）  · 时钟/日期/系统状态                  │
│  · AI 快捷入口 / 开发工作区       · 媒体胶囊 / 歌词                    │
│  · File Shelf / Calendar / Clipboard / Quick Search / Notes ...        │
│  · 共享 D2D 设备/文本格式/图标缓存、按可见性按需绘制                   │
└───────────────┬──────────────────────────────────────────────────────┘
                │
┌───────────────▼──────────────────────────────────────────────────────┐
│ Aevora Service（slu-service.exe，系统计划任务）                        │
│  · 任务栏守卫/恢复（sluhk.dll）、启动、休眠/唤醒、TaskbarCreated 恢复   │
└──────────────────────────────────────────────────────────────────────┘
```

## 2. 组件边界

- **Aevora Core**：统一 Rust 核心服务，负责应用身份识别、窗口生命周期、WinEvent/会话/电源/显示器事件（单处订阅、分发给组件，避免每组件重复注册）、组件注册与状态、布局、配置持久化、共享缓存、资源调度、性能策略、错误恢复。现有 `system_modules/*`（apps、app_previews、media_players、media_waveform、clipboard、start、system_info、power、monitors、system_tray、notifications 等）继续作为 Core 能力复用，禁止重复实现已有成熟 Rust 模块。
- **Aevora Native UI**：原生常驻渲染层（Rust + windows-rs + Win32/Direct2D/DirectWrite/DirectComposition/DWM/WinRT），承载 Dock、时钟/日期、AI 快捷入口、开发工作区、媒体/歌词、日历、File Shelf、简单系统状态等高频常驻/交互组件；共享渲染设备与缓存；按可见性事件驱动绘制（无变化不重绘、不可见停止渲染）。
- **Aevora Widget Engine**：轻量内置组件引擎：组件注册/添加/移除/启用/禁用/尺寸/位置/网格对齐/配置/生命周期/渲染资源共享/状态保存/多布局；官方组件原生实现并随源码贡献，不默认保留复杂第三方运行时插件市场（本地已有自定义 widget 在兼容期继续支持）。
- **Aevora Settings**：复杂管理界面暂时保留 Tauri/WebView2，按需创建、关闭销毁、不随桌面常驻、不重复创建浏览器运行环境；长期再评估原生化以实测收益和视觉还原为准。
- **Aevora Service**：`slu-service.exe` 保留系统服务/任务栏守卫/恢复职责；不新增无必要常驻进程。

## 3. 迁移路径（分阶段、可回滚，需用户确认）

| 阶段 | 内容 | 可回滚性 |
|---|---|---|
| 0（当前已完成） | 稳定版快照/配置/分支；V3 分支低风险优化（`fa79512`、`ad89d91`）；完整审计与调研文档 | 独立提交 + 稳定分支 `aevora/brand@7d17138` |
| 1（Phase 3） | 原生原型：P0 玻璃时钟 → P1 Tooltip/菜单 → P2 最小 Dock → P3 File Shelf；同口径实测对照 | 原型在 `source/prototypes/aevora-native-lab/` 独立目录/二进制，未接入正式版 |
| 2（Phase 4） | 架构对比定稿与用户确认（推荐 B 混合原生；C 全原生仅在数据支持且确认后） | 文档/数据审阅，不改正式版 |
| 3（Phase 5） | Core 抽出组件接口 + Native UI 宿主启动；首个迁移组件 P0 时钟（保留 `fliex-clock` 兼容布局配置或并行可用）；C 类上游模块裁剪按确认清单 | 逐组件开关；旧 WebView 组件保留回退路径 |
| 4（Phase 6） | Widget Engine 注册表 + `layouts.json` + 组件库 + 编辑模式 + Classic 默认布局恢复 | 新布局独立于现有 `state.yml`/`settings.json`（升级不重置） |
| 5（Phase 7） | P1 File Shelf → Calendar → Clipboard → Recent Files → Quick Search；P2/P3 后续 | 每组件默认禁用；独立数据文件 |
| 6（Phase 8） | 全量回归/视觉对比/性能长测/安装卸载/配置迁移/开源文档（见 `performance-standard.md`） | 全量备份与回滚方案 |

## 4. 性能策略（核心）

- 统一 `Performance Manager`：状态 `正常/部分遮挡/完全遮挡/隐藏/全屏应用/游戏模式/电池/锁屏/休眠/恢复`；事件驱动（现有 WinEventHook/DWM/session/power/display 事件），去抖/合并/节流，**禁止高频全窗口枚举**。
- 三策略：标准（完整视觉与优化后的默认资源管理）、轻量（更积极回收、暂停不可见动画、减少非必要视觉计算、共享兼容环境）、游戏模式（隐藏不必要桌面组件、暂停后台视觉渲染、释放可安全释放的 WebView、保留必要系统事件、不抢焦点、周期读写最小化；退出自动恢复；保留手动控制与防误判普通最大化/全屏视频）。
- 生命周期：`Registered → Disabled → Creating → Active → Hidden → Suspended → Destroyed`；未启用 0 专属窗口/线程/监听/定时器；回收时间按组件使用频率/重建延迟分别设置；不强制清工作集、不隐藏进程、不改统计口径。

## 5. 视觉与配置兼容

- 统一设计 tokens 从现有源码/主题提取（Liquid Glass / Bento Grid / Minimalism / macOS 克制交互 / Windows 使用习惯）；原生渲染必须截图对比验证，不把界面做成简陋原生工具窗口。
- 现有 `settings.json`、`state.yml`、主题（`@default/theme`、`@local/editorial`）、壁纸、图标包、`fliex-clock`/`developer-shortcuts` 配置保留；新增布局/组件状态用独立 `layouts.json`/组件数据文件，升级不覆盖用户桌面，`Aevora Classic` 可主动恢复。
- 旧 WebView2 profile 兼容前提（`ad89d91`）：历史 `unstableOptimizations=true` 用户从 `gpu-unstable`/`no-gpu-unstable` 切到稳定 `gpu`/`no-gpu` 会丢失旧 profile localStorage；受影响项包括 Dock 容量/宽度/动画/悬停/堆叠键（`aevora.dock.*`）与音乐偏好/本地歌词（`fliex.music.preferences.v1`、`fliex.music.lyrics.v1:<trackKey>`）。正式发布前必须先实现旧 profile 临时兼容或离线导出/恢复并经用户确认；当前用户 `unstable=false`/GPU=true 不受影响。

## 6. 当前真实状态与未完成项

- 当前运行仍是稳定版 2.8.13（`7d17138`，`runtime/seelen-ui.exe` PID 35984）；V3 分支源码改动未构建/未部署；`cargo check --offline --locked -j 1 -p seelen-ui` 已通过（`6995922` 修复 `fa79512` 启动菜单懒加载静态块编译错误，0 errors / 3 warnings）。
- Phase 3 最小原型已完成并实测（详见 `native-prototype-results.md`、`file-shelf-prototype-results.md`）：P0 时钟 39.76 MB、P1 Tooltip 可见 35.20 MB / 隐藏 1.28 MB、P2 最小 Dock 38.63 MB、P3 File Shelf 1.99 MiB（5min/45 轮，CPU 中位 0%）；共享宿主首轮探针（P0+P1+P2 单进程单窗口）45.77 MB，对比三独立进程 113.59 MB 约省 60%；多窗口探针（同进程三个独立分层窗口/各自 HwndRenderTarget、共享 D2D/DirectWrite 工厂/格式/图标源）45.90 MB、隐藏 Tooltip 44.14 MB，说明窗口/render target 数量边际很小、共享工厂/格式/缓存是关键。
- 目标性能：第一阶段 ≤250 MB（当前 572–583 MB，未达标）、正式版 ≤150 MB；方案 B 估算 ~190–230 MB 仍需 Phase 5 正式全组件宿主（全部组件/隐藏后释放/交互/多显示器/DPI）与设置页关闭释放 WebView2 组后的实测确认，当前不能宣称 ≤150 MB 已达成。
- 源码借鉴边界：Wisp/Vitrine/PixelPerch（均 MIT，固定 SHA）粗读完成，详见 `native-runtime-source-review.md` 与 `architecture-comparison.md` §5。只借鉴共享 D2D/DWrite/text layout/位图 LRU 缓存、DWM 预览函数、版本化布局模型与可见性门控；**不复制**另一个 Dock/任务栏接管层、通用 WinEventHook/采集线程、QuickJS 默认运行时、壁纸/通知/更新服务、多 timer 架构；未构建/运行外部项目，不引用其宣传性能数字。
- 仍待验证：Phase 5 正式全组件共享宿主（三独立分层窗口探针已完成 45.90 MB / 隐藏 Tooltip 44.14 MB，但仍缺全部组件、显示→隐藏后释放、设备丢失、交互、多显示器/DPI）、设置页 WebView2 组完全释放、P0–P2 交互实机补验（本轮桌面因外部原因锁屏）、P3 外部 Explorer/浏览器/Office 真实拖放与 Shell 文件夹直接 Drop 超时问题（必要时 `CFSTR_SHELLIDLIST`/Shell item array）、V3 方案 A 构建与隔离同功能测试（当前收益未验证，保留正式 runtime，不假定 150 MB 达标）、全量视觉/性能长测与睡眠唤醒矩阵。
- 视觉等价边界（Clock 原型审查）：P0 原生时钟是独立 D2D context 的透明深色卡片（39.33–39.78 MiB private），仅作技术证明，**不是 Classic 视觉等价**；正式方案保留当前壁纸直出时钟与原字重，P0/P1/P2 差异与实测范围需在后续每份报告中保留。P2 Dock `item_specs()` 为示例路径且默认禁止 launch，不作为真实启动/激活验收；真实激活须读稳定 Dock `state.yml` 真实路径或使用测试探针且不改配置；动态窗口生命周期、DWM 预览、音频胶囊等不可当完整 Dock 对照。裸 GDI File Shelf 1.99 MiB 与 D2D 35–40 MiB 的对比说明共享设备上下文及整宿主边际成本仍需 Phase 5 正式多窗口共享宿主验证。
- 所有新增组件、上游裁剪、正式渲染架构替换、配置迁移（含 `ad89d91` 旧 profile 兼容方案）均需用户确认后再实施。

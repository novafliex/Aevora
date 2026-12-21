# Aevora V3 架构对比（architecture-comparison，Phase 4 讨论稿）

- 日期：2026-12-21（最后更新 15:10 左右）；依据：基线 `performance-baseline.md`、`resource-process-map.md`、源码/生命周期审计（`resource-lifecycle-audit.md`、`webview-process-analysis.md`、`upstream-feature-audit.md`）+ 开源调研（`opensource-architecture-research-v3.md`、`native-runtime-source-review.md`）+ Phase 3 实测（`native-prototype-results.md`、`file-shelf-prototype-results.md`、`v3-phase3-independent-review.md`）
- 状态：**Phase 4 讨论稿（已纳入 P0–P3 原型与共享宿主首轮实测、原生项目源码精读）；最终架构决策、正式迁移/裁剪/配置迁移均需用户确认。**

## 1. 同一口径对照表

| 维度 | 方案 A 精简 Tauri/WebView2 | 方案 B 混合原生（Rust 核心 + 原生常驻 UI + 按需 WebView2） | 方案 C 全原生 |
|---|---|---|---|
| 常驻私有内存（实测/估算） | 当前 572–583 MB；优化后仍有主进程 146 + GPU 152 + 至少 3 常驻 renderer → **>400 MB**；达不到 ≤250/150 MB | 主进程 ~146 + 服务 3.7 + 原生共享宿主首轮探针 **45.77 MB 单窗口 / 45.90 MB 三独立分层窗口**（共享 D2D/DirectWrite 工厂/格式/图标源；隐藏 Tooltip 44.14 MB；三独立进程合计 113.59 MB，共享后约省 60%）+ 设置页关闭时无 WebView2 组 → **~190–230 MB 估算**（仍待 Phase 5 正式全组件宿主与设置页释放实测） | 主进程/服务 + 全原生 UI → **~100–170 MB**（理论可达 50–150 MB；未实现） |
| 空闲 CPU/GPU | 0.15% / 0%（已有）；优化后预计略低，**尚未构建 V3 后实测** | 事件驱动原生渲染：P0/P1/P2/共享宿主独立采样空闲 CPU 中位 0%（P0 60s max 0.0115%），GPU 0；P3 File Shelf 5min CPU 中位 0%/max 0.0101%；正式宿主交互负载仍需实测 | 低（未实测） |
| 进展速度 | 快（已提交 `fa79512`/`ad89d91`；`6995922` 修复编译错误；尚未构建/采样） | 中慢（需逐组件重写 UI 并视觉/交互回归）；P0–P3 最小原型与共享宿主首轮探针已完成 | 最慢（全 UI 重写） |
| 视觉还原风险 | 无 | 高（Dock/媒体/菜单需 Direct2D 复刻 Liquid Glass/动画；P0–P2 当前为色键+全局 alpha 原型，非逐像素 Acrylic） | 最高 |
| 功能保留 | 100% | 逐组件验证；P2 最小 Dock 尚未覆盖预览/媒体/箭头/右键/拖拽；P3 File Shelf 外部 Shell 拖放兼容未完成 | DIY 插件生态需重写/JS 引擎 |
| DIY/第三方组件 | 现有 Svelte/vanilla 插件继续用，每组件可能 1 WebView | 官方组件原生共享；社区组件需新接口/原生能力（Vitrine 布局模型可参考，不默认引入 QuickJS） | 全原生组件接口 |
| 维护/上游同步 | 与 Seelen UI 上游结构一致，易同步 | 分叉 UI 层，需自维护原生渲染层；可借鉴 Wisp/Vitrine/PixelPerch 设计但不复制实现 | 完全脱离上游 |
| 回滚 | 每个提交独立 revert；保留稳定分支 | 原型独立目录、不接入正式二进制；可按组件回退 | 同 B，但范围最大 |
| 实施前提 | 立即（但 profile 迁移兼容必须先解决，见 §7） | 先完成 Phase 5 多分层窗口共享宿主、设置页释放实测、P0–P3 功能/视觉/交互补齐与用户确认 | 用户明确确认且 B 结果证明必要 |

## 2. 为什么方案 A 无法单独达标（真实进程数据）

- 主进程 `seelen-ui.exe` 私有内存 **146.0 MB**（Tauri/WebView2 宿主 + Rust 核心与 24 系统模块）。
- WebView2 GPU 进程 **152.0 MB** + Browser 43.4 MB + 2 Utility 19.3 MB + Crashpad 3.1 MB = **217.8 MB**（单个 `gpu` 组基础设施）。
- 仅这两项已 **363.8 MB**，超过第一阶段目标 250 MB；即使去掉所有常驻 renderer 也不可能靠 WebView2 架构达到。
- 5 个常驻 renderer 共 **215.9 MB**（28.5–63.7 MB/个）；18 lazy widget 在未打开时确为 0 renderer（60s 内临时出现 2 个短命 renderer 后退出）。
- 因此：**方案 A 的目标是稳定降到 ~450–550 MB 并降低 CPU 唤醒/启动时延**，不是达到 150 MB；达到 150 MB 需方案 B（实测共享宿主固定成本约 46 MB，估算 ~190–230 MB，仍需进一步优化主进程/设置页）或 C。
- 方案 A 的三个 V3 提交已通过 `cargo check`（0 errors / 3 warnings），但**未构建 release、未部署、无优化后内存/CPU 实测**，不得把估算当结果。

## 3. 推荐路线（Phase 4 决策建议，待用户确认）

1. **现在—短期**：保留方案 A 的低风险优化作为回退（`fa79512`/`ad89d91`/`bcc0de8`/`6995922`），在用户确认窗口内修复后构建 V3 二进制并隔离采样；`ad89d91` 的旧 WebView2 profile 配置/歌词兼容必须先规划并获用户确认，未解决前不得正式发布。
2. **Phase 3 原型已完成**：P0 原生时钟 60s 私有内存中位 39.76 MB、P1 Tooltip 可见 35.20 MB / 隐藏 1.28 MB、P2 最小 Dock 38.63 MB；P3 File Shelf 5min 私有内存中位 1.99 MiB、CPU 中位 0%。**共享宿主首轮探针（单进程/单窗口/共享 D2D+DirectWrite 工厂/格式/图标缓存，同窗绘制 P0+P1+P2）为 45.77 MB，相比三独立进程 113.59 MB 约省 60%**；**多窗口探针（同进程三个独立分层窗口/各自 render target、共享工厂/格式/图标源）为 45.90 MB，隐藏 Tooltip 44.14 MB**，说明窗口数本身边际很小，共享工厂/格式/缓存与隐藏不创建 render target 是关键。
3. **最终推荐（待用户确认）**：**方案 B 混合原生架构**——Rust Core（复用现有后端/身份/事件/媒体/预览/配置/任务栏守卫）+ **单一共享 Aevora Native UI 宿主**（Dock/时钟/媒体/工具提示/日历/File Shelf 等原生组件，共享 D2D/DWrite/图标缓存，按可见性门控与隐藏释放）+ 按需 Tauri 设置页（关闭销毁、不常驻 WebView2）；新增组件默认走原生 Widget Engine，不新增常驻 WebView。P3 File Shelf 的 Shell item-array 兼容与外部 Explorer/浏览器/Office 真实拖放验收必须在正式迁移前完成。
4. **方案 C** 只在 B 落地后仍有显著内存缺口且用户确认时评估；不直接全量重写。

## 4. 实测进度与仍待补项

已完成（证据见 `docs/native-prototype-results.md`、`docs/file-shelf-prototype-results.md`、`backup/v3/`）：
- ✅ P0 原生时钟：60s 采样、150% DPI 离屏快照、锁屏前桌面显示截图；空闲 CPU max 0.0115%、GPU 0。
- ✅ P1 原生 Tooltip：可见 61.4s / 隐藏 32.1s 采样；隐藏不初始化 D2D/DWrite 时 1.28 MB / 7.39 MB WS / 4 线程 / 87 句柄。
- ✅ P2 最小原生 Dock：61.9s 采样、离屏快照（10 图标 + 运行指示点）；滚轮整图标吸附单测通过。
- ✅ P3 File Shelf：301.5s / 45 轮采样（1.99 MiB 私有中位、CPU 中位 0% / max 0.0101%、1 进程）；50 次 OLE 回调、同窗口多文件真实鼠标 OLE 拖放通过。
- ✅ 共享宿主首轮探针：62.3s 采样，单进程 45.77 MB、6 线程、245 句柄，对比三独立进程 113.59 MB / 20 线程 / ~640 句柄。
- ✅ 多窗口共享宿主探针（`native-shared-windows`）：三独立分层窗口/各自 HwndRenderTarget、共享 D2D/DirectWrite 工厂与格式/图标源；64.96s/8 样本 45.90 MB（45.85–47.48）、WS 71.19–72.16 MB、线程 6–8、句柄 248–249、CPU 0%、GPU 0%；`--hide-tooltip` 28.11s/4 样本 44.14 MB、WS 59.86–60.06 MB、243 句柄。

仍待补（不阻塞“B 作为实验主线”，但阻塞正式发布/迁移决策）：
- ⏳ 正式全组件宿主：三个场景的多窗口共享宿主探针已完成，但仍需全部组件、显示→隐藏后再释放资源、设备丢失恢复、多显示器/DPI 变化、完整交互延迟；当前探针仍是静态测量程序。
- ⏳ 设置页打开→关闭后 WebView2 进程组/私有内存是否完全释放的实测（之前仅 60s 观察短命 renderer）。
- ⏳ P0–P2 交互实机验收（本轮桌面因外部原因锁屏，P1 热键、P2 悬停/滚轮/点击、P0 跨分钟实机刷新仅在文档标注未验证；P2 只有滚轮纯函数单测）。
- ⏳ P3 外部 Explorer/浏览器/Office 真实拖放与 Shell 文件夹直接 Drop 超时问题；必要时采用 `CFSTR_SHELLIDLIST`/Shell item array 兼容。
- ⏳ V3 方案 A 二进制构建与隔离同功能测试（当前未验证）；P1/P2/P3 全功能视觉与性能长测（5min/15min/2h、睡眠唤醒、全屏、全 DPI）。
- ⏳ 旧 WebView2 profile 迁移兼容与用户确认（见 §7）。

## 5. 原生运行时源码补充精读（固定 SHA）与借鉴边界

完整记录见 `docs/native-runtime-source-review.md`（提交 `6c4145d`；本地浅克隆只读，**未构建/运行外部项目，未复制其代码，不引用其宣传性能数字**）。三个项目均为 MIT，许可与固定提交如下：

| 项目（许可证 / 固定提交） | 可借鉴设计 | 不采纳/风险 |
| --- | --- | --- |
| Wisp（MIT，`89fc01e8c95e6a0b2ccc99caa82a1e4371a04640`） | `src/render.rs` 单线程 D2D 工厂 + 共享 DWrite 工厂、按文本/宽度复用 text layout、按 key 缓存位图；设备生命周期与尺寸变化重建；`preview/host.rs` DWM thumbnail 注册/注销参考 | 存在多个 timer 分支，并非全事件驱动；进程外 WinEventHook + 窗口枚举、独立 worker；Aevora 已有自己的系统事件/DWM 预览，**不引入第二个 Dock/任务栏接管层，不复制通用钩子/线程**；位图缓存 2048 后整批清理应改为有预算 LRU |
| Vitrine（MIT，`58d8b6e54033d32577beeeebf2c59ada5a6dff4c`） | `vitrine-widgets/src/layout.rs` 版本化 Layout（版本/网格/实例 ID/包组件/monitor/x-y-w-h/settings）、默认布局与原子保存、监视器/实例碰撞检查；`vitrine-desktop` DirectComposition/输入/suspended 状态；`vitrine-render` 场景布局 | 独立 `vitrine-script` 依赖 QuickJS 0.14，**Aevora 官方组件暂不引入 QuickJS 默认常驻依赖**；不能沿用其空布局覆盖老用户（Classic 默认布局必须保留）；组件系统采样线程不能每组件重复创建 |
| PixelPerch（MIT，`9163a7a7bdf76f8ee5ee34ef0b7afb48ba615df3d`，windows 0.101） | `ui/painter.rs` 按字号/字体/权重/对齐缓存 text format；可见时才部分鼠标轮询；歌词/可见性切换门控；`panels/mod.rs` visibility callback | windows crate API 版本与 Aevora 0.62.2 相差大，直接复制会制造维护/版本成本；存在多个 timer、歌词 timer，不能宣称原生必然接近零 CPU；不引入其壁纸/通知/更新服务/全局钩子 |

对本架构的直接约束：
- Native UI 宿主统一持有 D2D/DWrite 工厂、文本格式与图标/位图缓存，缓存必须有字节/容量预算的 LRU，禁止整批清空造成突发；分辨率/DPI/设备丢失时只失效受影响资源。
- 复用 Aevora 现有系统模块/WinEvent/DWM 预览/媒体会话/歌词时序，不重复注册钩子或新建采集线程；可见性门控与隐藏释放沿用 `Performance Manager` 状态机。
- Widget Engine 布局模型借鉴 Vitrine 的版本化/原子保存/碰撞检查思路，但独立实现且默认 `Aevora Classic` 不被覆盖；QuickJS/动态脚本市场暂不引入。
- 所有第三方仅作设计参考，许可证明细已记录；外部项目在本机没有统一功能范围实测，不能作为 Aevora 性能证据。

## 6. Phase 3 实测摘要（统一口径，详见各报告）

| 原型 | 采样 | 私有内存 | Working Set | 线程 / 句柄 | CPU / GPU | 关键限制 |
| --- | --- | --- | --- | --- | --- | --- |
| P0 原生时钟（独立进程） | 61.83s / 10 | median 39.76 MB | 51.70 MB | 6 / 195 | max 0.0115% / 0% | 锁屏/全屏暂停未实现；非逐像素 Acrylic |
| P1 Tooltip 可见（独立进程） | 61.42s / 8 | median 35.20 MB | 47.47 MB | 6 / 197 | 0% / 0% | 热键切换未实机验证 |
| P1 Tooltip 隐藏（未初始化 D2D） | 32.07s / 5 | 1.28 MB | 7.39 MB | 4 / 87 | 0% / 0% | 仅隐藏启动态；显示后需重建资源 |
| P2 最小 Dock 可见（独立进程） | 61.86s / 10 | median 38.63 MB | 54.48 MB | 8 / 242 | 0% / 0% | 无预览/媒体/箭头/右键/拖拽；交互未实机验证 |
| 共享宿主探针（P0+P1+P2 单进程单窗口） | 62.33s / 9 | median **45.77 MB** | ~70 MB | 6 / 245 | 0% / 0% | 单窗口合成；未验证全部组件/隐藏回收/交互 |
| 多窗口共享宿主探针（同进程 3 个独立分层窗口） | 64.96s / 8 | median **45.90 MB**（隐藏 Tooltip 44.14 MB） | 71.19–72.16 MB（隐藏 59.86–60.06 MB） | 6–8 / 248–249（隐藏 243） | 0% / 0% | 静态场景测量程序；共享工厂/格式/图标源，窗口/RT 边际很小；非正式全组件宿主 |
| P3 File Shelf（独立裸 Win32/GDI/OLE） | 301.5s / 45 | median **1.99 MiB** | 13.96 MiB | 1（1–7）/ 173 | 中位 0% / max 0.0101%；无该 PID GPU 计数器 | 50 次为 OLE 接口回调；Shell 文件夹直接 Drop 超时；外部 Explorer/浏览器/Office 拖放未验证 |

- 关键结论：独立原生进程每个有约 35–40 MB 固定 D2D/DWrite 成本；共享宿主首轮实测单窗口 45.77 MB、多窗口（3 个独立分层窗口/各自 render target）45.90 MB（隐藏 Tooltip 44.14 MB），相对三独立进程 113.59 MB 省约 60%，支持“单一共享 Native UI 宿主”，且表明窗口数本身不是主要成本、共享工厂/格式/缓存与隐藏不创建 render target 才是关键。但探针仍是静态场景测量程序，未覆盖正式全组件宿主/隐藏后释放/交互/多显示器，且主进程 146 MB 仍在，**不能据此宣称正式版 ≤150 MB**。
- P3 的 1.99 MiB 证明裸 Win32/GDI/OLE 的低频非渲染组件可接近零成本，但**不能**外推为 D2D 宿主或完整 File Shelf 成本。

## 7. 正式发布/迁移前置风险与用户确认项

1. **`ad89d91` WebView2 profile 收敛兼容性（阻断正式发布）**：当前用户 `unstableOptimizations=false`、`hardwareAcceleration=true`，`gpu` profile 不变；但历史 `unstable=true` 用户会从 `gpu-unstable`/`no-gpu-unstable` 切到 `gpu`/`no-gpu`，旧 profile localStorage 不会加载，会丢失 Dock 偏好（`aevora.dock.maximum-width-percent.v1`、`max-visible-apps.v1`、`hover-scale.v1`、`animation.v1`、`stack-windows.v1`）与音乐偏好/本地歌词（`fliex.music.preferences.v1`、`fliex.music.lyrics.v1:<trackKey>`）。正式发布前必须规划旧 profile 临时兼容或离线导出/恢复，并经用户确认；建议升级首版只读兼容导入 + 备份旧目录，或独立迁移工具先导出 JSON 再导入、保留旧目录。
2. **`fa79512` cursor 锁屏检查**：内层 `continue` 跳过本轮 100ms sleep，但外层循环顶部有 `!is_interactive()` 时 sleep(1s) 保护，不是持续紧循环；建议 V3 构建前改为显式休眠或退出本轮，避免边界竞态短唤醒。
3. **P3 Shell Drop 兼容**：程序化真实 Shell 文件夹直接 Drop 超时（>15s、无目标文件、源文件存在）；Explorer/浏览器/Office 真实拖放未验证，需前台验收并评估 Shell item array / `CFSTR_SHELLIDLIST`，保持 COPY-only、禁止移动源文件。
4. **共享宿主正式形态未完全验证**：单窗口（45.77 MB）与三独立分层窗口/各自 HwndRenderTarget（45.90 MB；隐藏 Tooltip 44.14 MB）探针已完成，但仍是静态场景测量程序；全部组件、显示→隐藏后的资源释放、设备丢失恢复、多显示器/DPI、交互延迟与视觉保真度仍需 Phase 5 实测；在用户确认前不迁移正式组件、不裁剪上游模块、不改用户配置/默认桌面。
5. **V3 方案 A 未实测，且尚不能独立运行同功能测试**：`cargo check` 通过（`6995922` 修复 `fa79512` 编译错误，3 warnings：`branded_label`/`initialize` 未用、`WebviewArgs.unstable` 未读），但未构建 release/部署/做同功能独立运行测试；在此之前所有内存/CPU/启动收益均标注**未验证**，必须保留正式 `runtime/`，不假定 ≤150 MB 达标，不能以估算替代实测。原型图与未验证项汇总见 `docs/native-prototype-results.md` §7。
6. **视觉等价与实测范围边界（Clock 原型审查补充）**：P0 时钟是独立 D2D context 的透明深色卡片（private 39.33–39.78 MiB），与当前正式 Classic 壁纸直出时钟及原字重**不等价**；`native-clock-crop.png` 右缘被其他窗口遮挡，仅作绘制参考，不能标为 Classic 视觉验收；正式版本必须保留当前壁纸直出时钟和原字重，P0 仅技术证明。P2 当前仅验证静态图标/运行指示点渲染与空闲资源采样（滚轮为纯函数单测），未验证真实悬停/滚轮/点击与完整 Dock 交互；**P2 `item_specs()` 是硬编码示例路径（含 `C:\Program Files`，本机软件实际多在 D 盘），默认禁止 launch（需显式 `--allow-launch`），不作为真实启动/激活验收**；真实激活试验必须读取稳定 Dock `state.yml` 真实路径或使用明确测试探针且不改用户配置；动态窗口生命周期、DWM 预览、音频胶囊/媒体等未实现/未验证，不可当完整 Dock 对照。继续 P2 时必须保留这些差异并在每份报告列出实测范围。共享设备上下文与整宿主边际成本（对比裸 GDI Shelf 1.99 MiB 与 D2D 单进程 35–40 MiB、单窗口共享探针 45.77 MiB）仍只能由 Phase 5 正式多分层窗口共享宿主实测确认。

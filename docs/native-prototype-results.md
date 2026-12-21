# Aevora Native Lab — Phase 3 原生原型实测结果与方案 A / Phase 0–2 收尾

- 日期：2026-12-21（约 13:40–14:10）
- 分支：`aevora/v3-lightweight`（本文件与 `source/prototypes/aevora-native-lab/` 为本次新增；未改动正式 `runtime/`、`release/`、用户配置、`state.yml`、`settings.json`）
- 对应分工：本会话负责 P0/P1/P2 原生原型、共享宿主可行性探针与 `docs/native-prototype-results.md`；`source/prototypes/file-shelf-lab/` 与 `docs/file-shelf-prototype-results.md` 由 P3 独立负责，本会话未触碰；P3 结果已按独立报告纳入本文 §3.2。
- 说明：本文件只记录**实际编译、运行、截图/离屏渲染与采样**得到的数据；桌面在采样后半段处于 Windows 锁屏状态（非本任务触发，也未尝试解锁），因此交互类项目与资源采样分开标注，不把代码检查当实机交互验收。

---

## 1. 新增交付物

| 路径 | 内容 |
| --- | --- |
| `source/prototypes/aevora-native-lab/` | 独立 Cargo crate（`[workspace]` 独立，不加入主 workspace），共享 `src/lib.rs` + 三个二进制 |
| `…/src/bin/native-clock.rs` | P0 原生玻璃时钟原型（Win32 + Direct2D HwndRenderTarget + DirectWrite） |
| `…/src/bin/native-tooltip.rs` | P1 原生 Tooltip/简单菜单表面（按需注册热键、隐藏不初始化 D2D/DWrite） |
| `…/src/bin/native-dock.rs` | P2 最小原生 Dock（真实 shell 图标、运行指示点、悬停放大、滚轮整图标吸附、点击 `ShellExecuteW`） |
| `…/src/bin/native-shared-host.rs` | Phase 5 前置可行性探针：单进程/单 D2D 工厂/单 DirectWrite 工厂/单 HWND render target 同时绘制 P0 时钟 + P1 Tooltip + P2 Dock，用于验证 35–40 MB 固定成本能否被多个原生组件分摊 |
| `…/src/bin/native-shared-windows.rs` | Phase 5 前置可行性探针（多窗口形态）：单进程共享 D2D/DirectWrite 工厂/格式/图标源像素，但创建三个独立分层顶层窗口（时钟/Tooltip/Dock）各自 HwndRenderTarget；支持 `--hide-tooltip` 测隐藏窗口边际成本；仅测量探针、非完整宿主、未部署 |
| `…/scripts/sample-native.ps1` | 只读采样：原型进程树 + Aevora 进程树，同口径 CPU/私有内存/工作集/线程/句柄/GPU/IO |
| `…/scripts/capture-window.ps1` | `PrintWindow` 窗口截图脚本（对分层 D2D 窗口返回黑色，因此以 `--snapshot` 离屏渲染为准） |
| `…/README.md` | 构建、运行、离屏渲染与采样说明 |
| `docs/native-prototype-results.md` | 本文件 |

### 构建与自检

- 工具链：本地 `D:\Software\Aevora\toolchain\rust-toolchain`（rustc `1.97.0-nightly` / cargo `1.97.0-nightly`），`--offline`、`-j 1`、`BelowNormal` 优先级。
- 依赖：仅本地缓存中的 `windows = 0.62.2` 与 `windows-numerics = 0.3.1`；未复制任何第三方项目源码。
- `cargo build --offline --release -j 1`：三个二进制均编译成功（无警告）。
- `cargo test --offline --release -j 1`：`wheel_scroll_snaps_to_whole_slots_and_clamps` 1 项通过（naive 整图标吸附/边界/无溢出钳制）。
- 离屏渲染（`--snapshot <file.bmp>`，经 `ID2D1DCRenderTarget` + DIB 输出 32 位 BMP，再由 Pillow 转 PNG）：
  - `backup/v3/native-clock-snapshot.png`（540×225，150% DPI 实际像素）
  - `backup/v3/native-tooltip-snapshot.png`（510×90）
  - `backup/v3/native-dock-snapshot.png`（786×96）
  - `backup/v3/native-shared-host-snapshot.png`（1122×405，同一窗口内同时绘制时钟 + Tooltip + Dock）
- 实机可见截图（锁屏前）：`backup/v3/native-clock-visible.png`（与桌面原时钟重叠，仅作“确实在桌面分层显示”的补充证据；干净画面对照以离屏快照为准）。

---

## 2. P0/P1/P2 实现与验收状态

| 项目 | 已实现（真实代码） | 已实际验证 | 未验证 / 限制 |
| --- | --- | --- | --- |
| P0 原生时钟 | 分层点击穿透置顶窗（`WS_EX_LAYERED|TOOLWINDOW|NOACTIVATE|TOPMOST|TRANSPARENT`）；D2D 圆角卡片 + 描边 + 红色强调竖线 + DirectWrite 时间/日期；分钟边界对齐 `SetTimer`，`--seconds` 秒模式；`WM_DPICHANGED` 重建；`--snapshot`；`--exit-after` | 60s 真实采样（下表）；150% DPI 离屏快照；桌面实机显示截图（锁屏前，右缘被其他窗口遮挡） | **仅技术证明，不是 Classic 视觉等价**：正式保留当前壁纸直出时钟与原字重；未实现锁屏/全屏/被遮挡暂停（仅分钟对齐无每秒轮询）；未实现多显示器选择/WorkArea 定位；未做 Wisp 等源码精读对照；未测试 100/125/200% DPI 与睡眠唤醒 |
| P1 原生 Tooltip | 分层点击穿透窗；D2D/DirectWrite 圆角卡片、强调色图标块、标题/副标题；`RegisterHotKey(Ctrl+Alt+T)` 切换显示；**隐藏时不创建 D2D/DirectWrite 资源**（首次可见绘制才 `ensure_resources`），隐藏时释放 render target；`--hidden`、`--snapshot` | 可见态 61.4s 采样、隐藏态 32.1s 采样（下表）；离屏快照 | 热键切换未实机按键验证（锁屏期间输入不到该桌面）；未接入真实 tooltip 触发/位置跟随；未做亚克力模糊（仅色键 + 全局 alpha 分层） |
| P2 最小原生 Dock | 分层交互窗（无 `TRANSPARENT`）；12 个应用项为**示例路径**（5 个固定项 + 7 个系统应用，含 `C:\Program Files` 等硬编码示例；本机软件多在 D 盘，示例路径不代表真实安装位置）；`SHGetFileInfoW` + `DrawIconEx` 提取图标并上传 D2D 位图；Toolhelp 进程快照判断运行状态绘制指示点；悬停放大 1.2×（不改布局）；滚轮按整图标 slot 吸附（含单元测试）；最多同时显示 10 项、超出滚轮滚动；**默认禁止 launch**，仅在显式 `--allow-launch` 时 `ShellExecuteW`；`--snapshot` | 61.9s 真实采样（下表）；D2D 离屏快照确认 10 图标 + 2 隐藏可滚、图标/角标/指示点渲染；`wheel_scroll` 单元测试通过 | **实测范围仅静态渲染与空闲资源**：示例路径不作为真实启动/激活验收；动态窗口生命周期、DWM 预览、音频胶囊/媒体、托盘恢复等均未实现/未验证，不能当完整 Dock 对照；未实现箭头、分隔线、拖拽排序、动画档位、右键菜单、多窗口堆叠；图标为 32px shell 图标放大（略软）；悬停/点击/滚轮未在锁屏后实机操作验证；与正式 Dock 的视觉/功能差异保留 |

| 共享宿主探针（Phase 5 前置） | 单进程/单窗口/共享 D2D 工厂、DirectWrite 格式与图标缓存，同时绘制 P0 时钟 + P1 Tooltip + P2 Dock；`--snapshot` | 62.33s 真实采样（45.77 MB 私有，见 §3）；离屏快照确认三组件同窗绘制 | 仅单窗口合成，未做多分层窗口/多 render target、交互、隐藏回收、多显示器；不代表正式宿主最终内存 |
| 多窗口共享宿主探针（Phase 5 前置） | 单进程共享 D2D/DirectWrite 工厂、格式与图标源，创建三个独立分层顶层窗口（时钟/Tooltip/Dock）各自 HwndRenderTarget；`--hide-tooltip` 测隐藏 Tooltip 边际成本 | 全可见 64.96s/8 样本 45.90 MB 私有；隐藏 Tooltip 28.11s/4 样本 44.14 MB 私有；窗口/渲染目标各自独立绘制 | 仅三种静态场景探针，未实现正式宿主全部组件、显示→隐藏资源释放、交互、多显示器/DPI 变化；仍非正式产品验收 |

---

## 3. 实测资源数据（真实采样）

- 采样脚本：`source/prototypes/aevora-native-lab/scripts/sample-native.ps1`（同 `sample.ps1` 口径：`Win32_Process` 内核+用户态时间、`PrivatePageCount`、`WorkingSetSize`、线程、句柄、`GPU Engine` 计数器、读写字节差；CPU 为整机归一化 `delta/1e5/dt/逻辑核数`；未做任何工作集裁剪）。
- 测试机：2560×1440 @150% DPI，CPU 逻辑核数 22；Aevora 正式实例（`D:\Software\Aevora\runtime\seelen-ui.exe` PID 35984）保持运行。
- 采样时段：约 13:47–15:10；P0 采样时桌面未锁屏；P1/P2/共享宿主/多窗口宿主采样时 Windows 已进入锁屏界面（外部触发，本任务未尝试解锁）。原型进程在锁屏下仍正常存活、消息循环/定时器可用，资源数据为进程真实值，但**不代表已做交互操作时的 CPU/延迟**。

| 原型 / 状态 | 采样时长（样本数） | Private Bytes（私有无工作集裁剪） | Working Set | 线程数 | 句柄数 | CPU（整机%） | GPU | 读写 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P0 时钟（可见，60s） | 61.83s（10） | min 39.33 / median 39.76 / max 39.78 MB | 51.70 MB（median） | 5–7（median 6） | 195–196 | max 0.0115%（60s 内仅分钟边界一次重绘，其余 0） | 0% | 0 KB/s |
| P1 Tooltip 可见（60s） | 61.42s（8） | min 35.03 / median 35.20 / max 35.28 MB | 47.47 MB（median） | 5–8（median 6） | 197–198 | 0% | 0% | 0 KB/s |
| P1 Tooltip 隐藏（30s，无 D2D 初始化） | 32.07s（5） | **1.28 MB（稳定）** | **7.39 MB** | 4 | 87 | 0% | 0% | 0 KB/s |
| P2 Dock 可见（60s，未交互） | 61.86s（10） | min 38.48 / median 38.63 / max 38.65 MB | 54.48 MB（median） | 7–9（median 8） | 242–243 | 0% | 0% | 0 KB/s |
| **共享宿主探针**（P0+P1+P2 同进程、单 HWND） | 62.33s（9） | min 45.37 / median **45.77** / max 45.77 MB | 69.77–70.49 MB（约 70 MB） | 6 | 245 | 0% | 0% | 0 KB/s |
| **多窗口共享宿主**（同进程、3 个独立分层窗口，全可见） | 64.96s（8） | min 45.85 / median **45.90** / max 47.48 MB | 71.19–72.16 MB | 6–8（结束 6） | 248–249 | 0% | 0% | 0 KB/s |
| 多窗口共享宿主（`--hide-tooltip`，隐藏窗不建 render target） | 28.11s（4） | **44.14 MB（稳定）** | 59.86–60.06 MB | 8 | 243 | 0% | 0% | 0 KB/s |
| 三个独立进程合计（上表 P0+P1 可见+P2） | 3 个独立采样 | **113.59 MB**（39.76+35.20+38.63） | 153.65 MB | 20（6+6+8） | ~640（195+197+242） | 0% | 0% | 0 KB/s |

- 原始 CSV：
  - `backup/v3/native-clock-60s.csv`
  - `backup/v3/native-tip-visible-60s.csv`
  - `backup/v3/native-tip-hidden-30s.csv`
  - `backup/v3/native-dock-visible-60s.csv`
  - `backup/v3/native-shared-host-60s.csv`
  - `backup/v3/native-shared-windows-all.csv`
  - `backup/v3/native-shared-windows-hide-tooltip.csv`
- 说明：一次早期 P1 隐藏采样（35.04 MB）发生在“隐藏窗仍收到首次 WM_PAINT 并初始化了 D2D/DWrite”的版本；修复为 `!visible` 直接返回后重测得到 1.28 MB，上表为修复后的真实数据，早期文件 `native-tip-hidden-60s.csv` 已被新数据取代。
- **共享宿主实测结论**：把 P0+P1+P2 放进同一进程/同一 D2D 工厂/同一 DirectWrite 工厂/同一 HWND render target 后，私有内存中位 **45.77 MB**，仅比单个独立原型高约 6–10 MB；相比三个独立进程合计 113.59 MB 节省约 **60%**，线程 6（对比 20）、句柄 245（对比约 640）、工作集约 70 MB（对比 153.65 MB）。
- **多窗口共享宿主实测结论**：改为三个独立分层窗口（各自 HwndRenderTarget，仍共享同一 D2D/DirectWrite 工厂、格式与图标源）后，全可见私有内存中位 **45.90 MB**（45.85–47.48 MB，WS 71.19–72.16 MB，线程 6–8，句柄 248–249），与单窗口探针 45.77 MB 基本持平（多两个窗口/两个 render target 的边际约 0.13 MB 中位，处于噪声/1.7 MB 峰值范围内）；隐藏 Tooltip（不为隐藏窗口创建 render target）时 **44.14 MB**（WS 59.86–60.06 MB、8 线程、243 句柄），相对全可见少约 1.8 MB 私有 / 12 MB WS。说明**窗口数本身不是主要成本，共享工厂/格式/缓存与避免为隐藏组件创建渲染目标才是关键**。
- **多窗口共享宿主探针 `native-shared-windows`（Phase 5 前置）**：单进程、共享 D2D/DirectWrite 工厂与格式/图标源，创建三个独立分层窗（时钟/Tooltip/Dock）各自 HwndRenderTarget。实测 64.96s/8 样本：私有内存中位 45.90 MB（45.85–47.48）、WS 71.19–72.16 MB、线程 6–8、句柄 248–249、CPU 0%、GPU 0%；`--hide-tooltip` 28.11s/4 样本：44.14 MB、WS 59.86–60.06 MB、8 线程、243 句柄。证据：`backup/v3/native-shared-windows-all.csv`、`native-shared-windows-hide-tooltip.csv`。结论：多窗口/render target 本身边际很小（相对单窗口探针 45.77 MB 仅 +0.13 MB 中位），共享工厂/格式/缓存是关键；隐藏窗口不建 render target 可省约 1.8 MB 私有 / 12 MB WS。限制：仍为静态场景测量探针，非正式宿主全组件/交互/隐藏后释放/多显示器验证，不能证明正式版 ≤150 MB。

### 3.1 关键发现（用于 Phase 4 决策）

1. **每个独立原生进程存在约 35–40 MB 的固定私有内存成本**：P0 时钟 39.8 MB、P1 可见 Tooltip 35.2 MB、P2 Dock 38.6 MB，与其界面复杂度几乎无关；GPU 利用率为 0、空闲 CPU 为 0。这部分来自 Direct2D/DirectWrite/DXGI 运行时与字体/资源缓存的私有提交，而不是卡片内容大小。
2. **隐藏状态可以做到很低**：P1 未初始化 D2D/DWrite 时仅 1.28 MB 私有 / 7.39 MB 工作集 / 4 线程 / 87 句柄，证明“按需创建、隐藏释放”的路线有效。
3. **共享宿主可显著摊薄固定成本（已实测；单窗口与多窗口均验证）**：P0+P1+P2 在 `native-shared-host` 单进程/单 HWND/共享工厂与格式下私有内存中位 45.77 MB（WS 约 70 MB、6 线程、245 句柄），而三个独立进程合计 113.59 MB / WS 153.65 MB / 20 线程 / 约 640 句柄；`native-shared-windows` 改为三个独立分层窗口/各自 HwndRenderTarget（仍共享工厂/格式/图标源）后中位 45.90 MB（隐藏 Tooltip 时 44.14 MB），与单窗口探针基本持平，说明窗口/render target 数量本身边际很小、共享工厂/格式/缓存是主要收益；**方案 B 采用单一共享 Native UI 宿主是正确方向**。限制：两个探针仍为静态场景测量程序，未覆盖正式宿主全部组件、显示→隐藏资源释放、完整交互与多显示器/DPI；正式 Phase 5 需按正式形态实现后复测。
4. **对 150 MB 目标的意义**：按 `docs/performance-baseline.md`，当前 572 MB 中主进程 146 MB、WebView2 基础组（GPU 152 + Browser 43 + Utility 19 + Crashpad 3）约 218 MB、5 个常驻 renderer 216 MB。若 Phase 5 将全部常驻 widget 迁入单个原生宿主并在不打开设置时销毁 WebView2 组，理论估算可落到约 **180–220 MB**；本轮实测支持“原生宿主自身约 40–46 MB 固定成本、多组件共享”的关键输入，但仍不能证明正式版 ≤150 MB（主进程 146 MB 本身仍是最大项，需要 Core 侧继续瘦身/裁剪），需要 Phase 5 实测共享宿主与设置页释放后的真实总量。
5. **File Shelf（P3）边界**：裸 Win32/GDI/OLE 的 1.99 MiB 说明低频非渲染组件可以接近零成本，但其 Shell 目标直接 Drop 超时与外部目标未验证是真实兼容风险，不能与 P0–P2 合并宣称“全部原生拖放已验证”。

---

## 3.2 P3 File Shelf 原生实验纳入 Phase 3 对比（来自 `docs/file-shelf-prototype-results.md`，本会话未改其路径）

- 提交：`b597661`（原型代码）、`2d3d687`（Shell Drop 兼容性诊断）、`e0f2ada`（实测报告）；报告 `D:\Software\Aevora\docs\file-shelf-prototype-results.md`；原始 CSV `backup/v3/file-shelf-lab/file-shelf-5min.csv`。
- 真实资源（独立 C++ Win32/GDI/OLE GUI 原型 PID 2144，3 项路径引用，45 轮 / 301.50s）：私有内存中位 **1.99 MiB**（1.99–2.18）、Working Set 中位 13.96 MiB、Private WS 中位 1.45 MiB、整机归一化 CPU 中位 **0%** / 最大 **0.0101%**、该 PID 无 GPU Engine 计数器、进程数 1、线程中位 1（1–7）、句柄中位 173（173–181）、读/写均为 0 KiB/s（中位）。
- 功能验证边界：Unicode/目录/10 GiB 稀疏文件的 `CF_HDROP` 往返通过；**50 次 OLE 接口回调测试通过（不是 50 次鼠标拖放）**；MOVE 拒绝 / COPY 协商 / 取消通过；**同窗口多文件真实鼠标 OLE 拖放（用户授权前台输入后）通过**：从 Drag all 按钮拖到同一原型窗口目标区，真实 OLE 返回 Copy drop accepted，2 个路径保留并留存 `interactive-copy-accepted.png`，实际 Check paths 按钮也通过，源文件无损；第二次单行拖动因 Windows 拒绝窗口激活未发送输入；**程序化真实 Windows Shell 文件夹直接 Drop 超时（>15s 未返回、未生成目标文件、源文件存在）**；真实外部 Explorer、浏览器、Office 鼠标拖放仍未验证；多组持久化、快捷键、摇晃呼出、组件库与 DIY 集成未实现（测试原型已关闭）。
- 对 Phase 4 的输入：
  1. P3 的 ~2 MiB 来自裸 Win32/GDI/OLE、无 D2D/DWrite、无常驻 WebView，**不能**用来推断带 D2D/DWrite 的原生 Dock/时钟宿主也是 2 MB；相反，P0–P2 与共享宿主实测（45.77 MB）说明渲染栈与进程模型决定固定成本，P3 说明“非渲染型原生组件 + 按需引用模型”可以把常驻成本压到很低。
  2. 方案 B 的 Native UI 宿主应共享 D2D/DWrite/字体/图标缓存；File Shelf 这类低频/非渲染组件可在显示时才创建资源（参考 P1 隐藏态 1.28 MB）。
  3. File Shelf 的 Shell Drop 兼容仍是实质风险：正式实现需在受控前台验收中验证 Explorer/浏览器/Office，必要时补充 Shell item array / `CFSTR_SHELLIDLIST` 数据对象；始终 COPY-only、禁止自动移动源文件；这些在用户确认后的 Phase 7 再做。

## 4. 方案 A（精简 Tauri/WebView2）评估与 Phase 0–2 收尾

### 4.1 方案 A 现状

- 已在 `aevora/v3-lightweight` 提交的低风险优化：
  - `fa79512` 隐藏 widget 不每 5s liveness ping、光标无订阅者不广播、AppPreviews 隐藏/恢复不 `PrintWindow`、Start Menu 懒初始化、预览隐藏释放；
  - `ad89d91` WebView2 数据目录按 GPU 收敛为两类、移除 `--process-per-site`、恢复后台 timer 节流与 occluded 后台化；
  - `bcc0de8` 修复 `tauri::Manager` 导入（使前两项可通过编译检查）。
- **未构建 V3 release、未部署正式 runtime**（遵守“Phase 4 决策后确认”与“暂不同时执行大型 Rust 构建”）；因此这些优化对真实内存/CPU 的降低幅度**尚无实测数字**，不得引用估算当结果。
- 结构性判断（来自已有基线，仍成立）：即使去掉全部常驻 renderer，主进程 146 MB + 单个 WebView2 组基础设施约 218 MB = **363.8 MB**，已经高于第一阶段 250 MB 与正式版 150 MB 目标。因此**方案 A 单独无法达标**，其合理目标是在真实 V3 二进制上把空闲稳态从 572 MB 降到约 450–550 MB 并减少唤醒/启动耗时；达到 ≤150 MB 需要方案 B（或用户确认后的方案 C）。
- 方案 A 后续落地前建议：在用户确认的窗口内构建 V3 `seelen-ui.exe`（低优先级），用隔离方式运行/采样（避免与正式实例双开同桌面），并测量设置页打开→关闭后 WebView2 进程组是否完全释放（目前未测）。

### 4.2 Phase 0–2 收尾核对

| 阶段 | 状态 | 证据 / 缺口 |
| --- | --- | --- |
| Phase 0 保护现有成果 | 基本完成 | 稳定分支 `aevora/brand@7d17138`、正式 `runtime/` 318 项校验与 `release/` 包仍在；正式实例 PID 35984 自 11:23 运行未重启；快照/文档已由前序提交写入。**缺口**：设置页逐页截图/交互录屏仍未补采（不在本轮碰正式桌面的范围内）；`runtime/` 仍为稳定版而非 V3 版 |
| Phase 1 开源调研 | 基本完成 | `docs/opensource-architecture-research-v3.md` 已含 10 仓库核对；补充源码精读 `docs/native-runtime-source-review.md` 由提交 `6c4145d` 完成（Wisp/Vitrine/PixelPerch 固定 SHA，均 MIT；未构建/运行外部项目、未复制代码、不引用宣传性能数据），已纳入 `docs/architecture-comparison.md` §5 与 `docs/architecture-v3.md`。借鉴共享 D2D/DWrite 工厂、text layout/位图缓存（需有预算 LRU）、DWM 预览函数、版本化布局/原子保存、可见性门控；不采纳通用 WinEventHook/采集线程、第二 Dock/任务栏接管、QuickJS 默认常驻、壁纸/通知/更新服务与多 timer 架构。本会话原型仅用 windows-rs + Microsoft 官方 API，无第三方源码复制 |
| Phase 2 资源审计与低风险优化 | 已完成审计，优化待实测 | 基线/进程地图/生命周期/WebView 参数/上游冗余审计文档均已在 `docs/`；V3 三个 Rust 提交已存在。**关键复核**：`backup/v3/cargo-check-v3.log` 旧日志只有 `Checking seelen-ui` 没有 `Finished`，无法证明 V3 Rust 代码通过 check；本轮已重新以低优先级执行 `cargo check --offline --locked -j 1 -p seelen-ui`，日志见 `backup/v3/cargo-check-verify.log`，结果见下节。 |
| Phase 3 原型 | P0–P2 与共享宿主首轮探针完成并实测；P3 由独立终端完成（`b597661`/`2d3d687`/`e0f2ada`，本会话未改其路径） | 本文第 2–3 节与 §3.2；P0/P1/P2/共享宿主均为独立二进制/未接入正式版；P3 报告 `docs/file-shelf-prototype-results.md` |
| Phase 4 架构决策 | 讨论稿已完成，待用户确认 | `docs/architecture-comparison.md` 已纳入 P0–P3/共享宿主实测与 P1 源码精读、风险与发布前置；本轮数据支持方案 B 单一共享宿主方向，但 150 MB 未证明；禁止未确认迁移/裁剪 |

### 4.3 V3 Rust `cargo check` 复核结果

- 复核命令：`cargo check --offline --locked -j 1 -p seelen-ui`（`BelowNormal`、本地工具链；日志 `backup/v3/cargo-check-verify.log`）。
- **首次复核发现并修复了一个真实编译错误**：`fa79512` 在 `src/background/system_modules/start/application/mod.rs` 的 `ensure_initialized()` 内嵌 `static INITIALIZED: LazyLock<()>` 闭包中使用了 `Self::instance()`，触发 `E0401: can't use Self from outer item`。这也解释了旧日志 `backup/v3/cargo-check-v3.log` 只有 `Checking seelen-ui` 而无 `Finished` 的原因。已改为 `StartMenuManager::instance().load_all_items()`。
- 修复后复查：**EXIT=0，`Finished dev profile ... in 28.75s`，0 errors，3 warnings**：
  - `src/background/state/application/aevora_paths.rs`：`branded_label` never used（稳定版既有品牌路径辅助函数，未接入）
  - `src/background/system_modules/start/application/mod.rs`：`StartMenuManager::initialize` never used（保留的上游 eager 初始化兼容入口）
  - `src/background/widgets/webview/mod.rs`：`WebviewArgs.unstable` never read（`ad89d91` 合并 WebView2 profile 后字段尚未清理；属警告，不阻塞）
- 结论：Phase 2 的 V3 Rust 低风险改动现在通过类型检查；但**尚未构建 V3 release、未部署、未采样优化后内存/CPU**，方案 A 的真实收益仍待受控窗口实测。

### 4.4 Phase 4 决策风险与待确认项（含交叉审查）

1. **WebView2 profile 收敛兼容性（`ad89d91`，阻断正式发布，需用户确认迁移方案）**
   - 当前用户 `settings.json` 为 `unstableOptimizations=false`、`hardwareAcceleration=true`，因此当前使用的 `gpu` profile 路径不变，**当前用户不受影响**。
   - 但历史上开启过 `unstableOptimizations=true` 的用户，其 WebView2 用户数据位于 `gpu-unstable` / `no-gpu-unstable`；`ad89d91` 将 `WebviewArgs::data_directory()` 改为固定 `gpu` / `no-gpu` 后，这部分用户的旧 profile localStorage 不会被加载，表现为偏好重置或丢失：
     - Dock（`src/ui/svelte/weg/appManagement/capacity.ts`）：`aevora.dock.maximum-width-percent.v1`、`aevora.dock.max-visible-apps.v1`、`aevora.dock.hover-scale.v1`、`aevora.dock.animation.v1`、`aevora.dock.stack-windows.v1`。
     - 音乐（`libs/ui/music/policy.ts`）：`fliex.music.preferences.v1`（默认/锁定/手动音源、显示模式、隐藏状态、歌词偏移）以及本地导入歌词键 `fliex.music.lyrics.v1:<trackKey>`。
   - 处置要求：**在规划好旧 profile 临时兼容或离线导出/恢复这些键之前，不得正式发布 V3/方案 A 版本**；重大配置迁移必须经用户确认。建议实现二选一并在 Phase 5/8 验证：
     - 兼容读取：升级首个版本启动时检测旧 `gpu-unstable`/`no-gpu-unstable`，在备份旧目录后仅迁移/只读导入上述白名单 localStorage 键与本地歌词，保留旧目录可回滚（需定义冲突策略：新 profile 已有值优先还是旧值优先）；
     - 离线导出/恢复：提供独立迁移工具，先导出白名单键与歌词到 JSON 备份，再切换稳定 profile 并导入；不删除旧目录；用户确认后执行。
   - 同时注意 `WebviewArgs.unstable` 字段在合并后已不再读取（cargo check 警告），后续清理需保持序列化/配置字段兼容。
2. **`fa79512` 光标锁屏检查的内层 `continue`（低风险，建议 Phase 5 清理）**
   - `src/background/platform/cursor/windows.rs` 在 `has_listeners` 分支内再次检查 `!is_interactive()` 时使用内层 `continue`，会跳过本轮末尾的 `sleep(100ms)`；外层循环顶部已有 `if !is_interactive() { sleep(1s); continue; }` 保护，内层 `continue` 回到外层后会进入该 1s 休眠，**不是持续紧循环**（外层 1s 保护存在）。
   - 仍建议在 V3 构建前将该内层 `continue` 改为 `sleep(1s)` 或经标志退出本轮，确保任何单次迭代都不跳过休眠，避免边界竞态下 100ms 级唤醒/忙等；该点属代码审查项，未做专门实机 CPU 采样。

---

## 5. 未验证项与边界声明

1. **交互实机未验证**：采样后半段 Windows 锁屏，P1 热键切换、P2 悬停/滚轮/点击、P0 跨分钟实机刷新均未在真实输入下逐项操作；P2 滚轮吸附只有纯函数单测；P0 在锁屏前有桌面可见截图且启动后完成一次分钟刷新（采样 61.8s 内出现 0.0115% CPU 峰值）。这些项目不得写成“实机交互验收通过”。
2. **视觉保真度是原型级，不能标为 Classic 视觉等价**：使用 `WS_EX_LAYERED` 色键 + 全局 alpha，不是 DirectComposition 逐像素 alpha / Windows 11 Acrylic 材质；**P0 时钟是独立 D2D context 的透明深色卡片（60s CSV private 39.33–39.78 MiB），与正式 Classic 桌面时钟（当前壁纸直出、无深色卡片、原字重）不等价**；`backup/v3/native-clock-crop.png` 右缘被其他窗口遮挡，`native-clock-visible.png` 也只是锁屏前可见性补充证据，均不能作为 Classic 视觉验收。正式方案必须保留当前壁纸直出时钟和原始字重，P0 仅作技术证明。P1/P2 的圆角、字号、间距同样为近似值，未做与正式 `fliex-clock`/Dock 的像素级对比；P2 Dock 图标由 32px shell 图标放大，略软。
3. **P2 实测范围有限**：当前只完成静态图标/运行指示点渲染与空闲资源采样（及滚轮纯函数单测），未验证悬停/滚轮/点击真实输入与完整 Dock 行为；`item_specs()` 为示例路径（含 `C:\Program Files` 等硬编码，实际本机软件多在 D 盘），默认禁止 launch，不能把示例路径当作真实启动/激活验收；真实激活试验必须读取稳定 Dock `state.yml` 的真实路径或使用明确测试探针，且不修改用户配置。动态窗口生命周期、DWM 预览、音频胶囊/媒体、托盘恢复等均未实现/未验证，不可当完整 Dock 对照。Dock 功能有意最小化，未实现箭头、预览缩略图、拖拽、媒体/歌词、动画档位、多窗口堆叠、右键菜单；12 项中的 7 项为系统应用示例，不代表正式 Dock 数据源；运行指示点仅按进程名匹配，未按窗口/AUMID 精细归并。继续 P2/正式 Dock 时必须保留与 Classic Dock 的差异并逐项列出实测范围。
4. **未做长测与异常场景**：无 5 分钟以上整机交互采样、无睡眠唤醒/Explorer 重启/多显示器/DPI 100·125·200%/全屏游戏/锁屏恢复暂停测试。
5. **未部署**：本轮没有改动 `D:\Software\Aevora\runtime`、`release/`、计划任务、用户配置或 `state.yml`；原型进程测试结束已全部停止；未启动任何正式迁移或裁剪。
6. **共享宿主仍为测量探针**：`native-shared-host`（单窗口合成，45.77 MB）与 `native-shared-windows`（三个独立分层窗口/各自 HwndRenderTarget、共享工厂/格式/图标源，45.90 MB；隐藏 Tooltip 44.14 MB）已验证共享工厂/格式的成本摊薄与隐藏窗口不创建 render target 的收益；但尚未实现正式宿主全部组件、显示后再隐藏的资源释放、完整 Dock/媒体交互、多显示器/DPI 变化与设备丢失恢复；第 3.1 节的 180–220 MB 仍是估算，需 Phase 5 按正式宿主形态复测。P3 File Shelf 的外部 Shell 目标超时与 Explorer/浏览器/Office 拖放未验证也需在正式迁移前解决。
7. **`sample-native.ps1` 口径限制**：`Get-CimInstance` 轮询实际步长约 6–7s（不是严格 5s）；CPU 为整机归一化，单核占满在 22 线程机上约为 4.5%（能显示 0.01% 量级）；不包含 GPU/磁盘以外的驱动私有内存；Aevora 列仅作同机背景，不用于与历史基线直接对比。
8. **外部环境**：桌面当前被 Windows 锁屏；本轮未尝试解锁或绕过锁屏；其他协作会话/应用（Orca、ChatGPT 通知等）可能影响整机背景负载，但不计入原型进程私有内存/线程/句柄。

---

## 6. 下一步（交回主会话与用户）

1. **已实际完成首轮共享宿主验证**：`native-shared-host` 单进程/单窗口合成 P0+P1+P2 为 45.77 MB 私有内存（对比三个独立进程 113.59 MB），支持方案 B 共享宿主方向。下一步做“多分层窗口 + 共享 D2D 设备/字体/图标缓存 + 隐藏前释放”的正式形态探针，复测内存/线程/句柄/空闲 CPU。
2. 与用户确认窗口后：低优先级构建 V3 `seelen-ui.exe` 前先修复/决定 §4.4 风险（至少清理 cursor 内层 `continue`；`ad89d91` profile 兼容迁移方案必须先获批），并在隔离/受控条件下采样方案 A 的真实收益；同时实测设置页打开/关闭后 WebView2 进程组释放情况。
3. Phase 4 定稿 `docs/architecture-comparison.md` 推荐路线并报用户确认；确认前不迁移任何正式组件、不裁剪上游模块、不动用户配置。推荐路线应明确：方案 B 混合原生（单一共享宿主）+ 保留方案 A 低风险优化作回退；方案 C 仅在 B 落地后仍不足且用户确认时评估；P3 的 Shell item-array 兼容与外部拖放验收纳入 Phase 7 前置；`ad89d91` 的旧 WebView2 profile 配置/歌词兼容迁移作为正式发布前置项，未获用户确认前不得发布。
4. 交互补验（用户解锁桌面后）：P0 分钟刷新/秒模式、P1 `Ctrl+Alt+T` 切换与隐藏释放、P2 悬停放大/滚轮吸附/点击打开（默认禁止 launch，先验证点击命中；真实激活仅在读取稳定 Dock `state.yml` 真实路径或使用明确测试探针且不改用户配置时，显式加 `--allow-launch` 单项验证启动）。
5. P3 File Shelf：先在前台验证 Explorer、浏览器、Office 的真实拖放，再决定是否补充 `CFSTR_SHELLIDLIST`/Shell item array；保持 COPY-only 与源文件不动。

---

## 7. 原型图与未验证项汇总（阶段收尾）

### 7.1 原型图 / 截图清单

| 文件 | 内容 / 用途 | 限制说明 |
| --- | --- | --- |
| `backup/v3/native-clock-snapshot.png` | P0 原生时钟离屏渲染（540×225，150% DPI 实际像素） | 透明深色卡片，**不是 Classic 壁纸直出时钟视觉等价**；离屏快照仅用于绘制/字体核对 |
| `backup/v3/native-clock-crop.png` | P0 桌面实机裁剪（锁屏前） | 右缘被其他窗口遮挡，仅作补充证据，不是 Classic 视觉验收 |
| `backup/v3/native-clock-visible.png` | P0 桌面实机全屏截图（锁屏前） | 与桌面原时钟/其他窗口重叠，仅作可见性补充证据 |
| `backup/v3/native-tooltip-snapshot.png` | P1 Tooltip 离屏渲染（510×90） | 原型视觉，未做与正式 tooltip 的像素级对比；未实机验证热键切换 |
| `backup/v3/native-dock-snapshot.png` | P2 最小 Dock 离屏渲染（786×96，10 图标 + 运行指示点，2 项隐藏可滚） | 示例路径 + 非完整 Dock；不含预览/媒体/箭头/右键/拖拽；默认禁止 launch |
| `backup/v3/native-shared-host-snapshot.png` | 共享宿主单窗口合成 P0+P1+P2（1122×405） | 仅单窗口合成探针，非正式多分层窗口宿主 |
| `backup/v3/file-shelf-lab/native-shelf-final-window.png` | P3 File Shelf 原生窗口（由 P3 独立原型生成） | 原生 API 实验界面，不是 Liquid Glass 视觉重构验收（详见 `file-shelf-prototype-results.md`） |
| `backup/v3/file-shelf-lab/interactive-copy-accepted.png` | P3 同窗口多文件真实鼠标拖放成功（Copy drop accepted） | 仅同窗口；外部 Explorer/浏览器/Office 未验证 |
| `backup/v3/native-*.csv`、`backup/v3/file-shelf-lab/file-shelf-5min.csv` | P0/P1/P2/共享宿主/多窗口共享宿主/P3 原始采样 CSV | P0 10 点/61.83s median 39.755 MiB、P1 可见 8 点/61.42s 35.195 MiB、P2 10 点/61.86s 38.625 MiB、单窗口共享宿主 9 点 45.77 MB、多窗口共享宿主 8 点 45.90 MiB（隐藏 Tooltip 4 点 44.14 MB）、P3 45 轮/301.5s 1.99 MiB（TERM 已交叉核对前四项）；多窗口探针为纯资源测量，无新截图 |

> `native-clock-first.png`、`native-clock-snapshot.bmp`、`native-tooltip-window.png`（PrintWindow 对分层 D2D 窗口返回黑色）、`native-dock-window.png`（同上）为早期过程文件，不作为视觉验收依据。

### 7.2 未验证项（截至阶段收尾）

- P0：锁屏/全屏/被遮挡暂停、多显示器/DPI 100/125/200%、睡眠唤醒、跨分钟/秒模式实机输入验证；Classic 壁纸直出视觉未实现/未对标（正式必须保留）。
- P1：`Ctrl+Alt+T` 实机热键切换、真实 tooltip 触发/位置跟随、显示→隐藏后的资源回落实测；亚克力/逐像素 alpha 未实现。
- P2：悬停/滚轮/点击真实输入；箭头、预览（DWM 缩略图）、分隔线、媒体/歌词/音频胶囊、拖拽排序、动画档位、右键菜单、多窗口堆叠、托盘恢复、动态窗口生命周期均未实现/未验证；示例路径不构成真实启动/激活验收。
- 共享宿主：三个独立分层窗口/各自 render target 已做首轮探针（`native-shared-windows`，45.90 MB 全可见 / 44.14 MB 隐藏 Tooltip），但正式宿主全部组件、显示后再隐藏的资源释放、完整交互、多显示器/DPI 变化与设备丢失恢复未实测；整宿主边际成本与 150 MB 目标未证明（当前仅估算 ~190–230 MB）。
- P3：真实外部 Explorer/浏览器/Office 鼠标拖放、Shell 文件夹直接 Drop 超时兼容（是否补 `CFSTR_SHELLIDLIST`/Shell item array）、多组持久化/快捷键/摇晃呼出/DIY 未验证或未实现；50 次为 OLE 回调非 50 次鼠标拖放。
- 方案 A：V3 提交仅 `cargo check` 通过，未构建 release、未部署、未独立运行同功能测试，**所有优化收益（内存/CPU/启动耗时）均未验证**；不假定 ≤150 MB；正式 `runtime/` 保持稳定版 `7d17138`（PID 35984）。
- 配置/发布：`ad89d91` 旧 WebView2 profile 迁移兼容方案未实现、未经用户确认，正式发布前不得发布；Phase 4 正式迁移/裁剪/配置迁移均需用户确认。
- 长测与全量回归：5/15 分钟、2 小时驻留、全屏游戏、睡眠唤醒、Explorer 重启、锁屏、Win+D、DPI/多显示器矩阵、微信/UU 窗口恢复、安装/卸载、翻译完整性等均未执行。

# Aevora 独立设计与轻量化重构路线（2026-12-23 晚更新）

## 0. 新定位与优先级

- 定位：主要服务于个人的轻量 Windows 桌面工作空间，不再复刻 Seelen UI 的页面/功能体系。
- 优先级：**使用舒适度 > 运行性能 > 视觉质感 > 功能数量**。
- 视觉：Minimalism + Liquid Glass；保留现有桌面布局（左上时钟/日期、右上状态栏、左侧 Workspaces、底部 Dock 与音乐胶囊、壁纸主体），统一圆角/细边框/克制阴影/低饱和玻璃；按壁纸明暗保证可读性。
- 性能目标（本阶段起）：**空闲状态下整个 Aevora 进程树 < 150 MB**（同时记录 WS / Private / Private WS / CPU / GPU / 线程 / 句柄；不虚报、不隐藏进程、不强制清工作集）。同时继续降低空闲 CPU（目标 < 0.2% 全核）与常驻进程数。
- 必保功能：Dock 生命周期/动态容量/溢出/窗口激活（含微信、QQ 等托盘应用）、状态栏与控制中心（Wi‑Fi/蓝牙/音量/亮度/电池/电源/链接）、时钟日期日历、Workspaces 自定义入口、QQ 音乐控制与歌词、文件临时收集区、全局快速启动器、轻量日历、统一设置中心、桌面模式。

## 1. 为什么 < 150 MB 必须脱离常驻 WebView2

实测证据（同一 Release、2560×1440/150% 桌面、空闲）：

| 架构状态 | 进程数 | renderer | WS | Private | 备注 |
|---|---:|---:|---:|---:|---|
| 原始（4 组件独立 WebView） | 11 | 4 | 1005.9–1019.3 MB | 618.5–642.0 MB | 4 renderer 合计 WS ≈443 MB / Private ≈248 MB |
| `--process-per-site` 共享 renderer（已部署） | 8 | 1 | 777.3 MB（静置后 732 MB） | 463.2 MB（复测 463.3 MB） | Private WS 365.8–381.7 MB；CPU 0.19–0.47% 全核（视活动） |
| 共享 + `--disable-gpu-rasterization`（实验） | 8 | 1 | 793.8 MB | 491.1 MB | 无收益，GPU 进程 ~152 MB 不变 |
| 共享 + `--enable-low-end-device-mode`（实验） | 8 | 1 | 785.6 MB | 513.8 MB | 更差（GPU 184 MB） |
| 共享 + `--in-process-gpu`（实验） | 7 | 1 | 885.1 MB | 501.7 MB | 更差（browser 涨到 236 MB WS） |
| 共享 renderer 单进程分解（20:32 静置） | 8 | 1 | 732.0 MB | 463.3 MB | host 165.3 / GPU 151.2 / renderer 81.5 / browser 39.5 / utility 19.2 / 其他 6.6 |

结论：即使把 4 个组件压缩到 1 个共享 renderer，WebView2 的固定底座（browser ≈40 MB Private + GPU ≈150 MB Private + renderer ≥80 MB + utility/crashpad ≈22 MB）已约 290 MB Private，加上 Tauri host 与服务后约 460 MB Private。**继续调 Chromium flags 无法达到 150 MB**（三次 flags 实验均无收益或更差）。必须把常驻桌面组件迁出 WebView2，改用原生共享宿主（Win32 + Direct2D/DirectWrite，必要时 DirectComposition），WebView2 仅用于按需打开的重界面（设置中心/复杂面板），并在关闭后释放到零常驻 WebView2 进程。

## 2. 目标架构：Aevora Native Shell + 按需 WebView2

```
Aevora host (Rust / Tauri, 单一进程)
├─ core          生命周期、配置迁移、事件总线、调度
├─ platform      Windows API（窗口/托盘/媒体/网络/蓝牙/亮度/电池/电源）
├─ shell         Dock 窗口管理、应用识别/激活/分组、托盘、桌面模式
├─ media         QQ 音乐 / Windows 媒体会话、歌词、封面
├─ native UI     Direct2D/DirectWrite 共享宿主（可见桌面组件）
│   ├─ 时钟 + 日期 + 日历
│   ├─ 右上系统状态栏（图标/电量/亮度/控制中心入口）
│   ├─ Workspaces（工作区与快捷入口）
│   └─ Dock + 音乐胶囊（或按实测决定保留原生/轻量方案）
├─ widgets       文件收集区、快捷启动器、日历、剪贴板（如启用）等原生/按需组件
├─ settings      Aevora 自有极简设置中心（按需 WebView2 或原生，关闭即释放）
└─ diagnostics   性能采样、组件开关、诊断导出
```

- 复用已有资产：`src/background/native_ui/`（共享宿主线程、Direct2D/DirectWrite、时钟窗口与布局适配）、`src/prototypes/aevora-native-lab/`（P0/P1/P2 与 shared host 的实测原型：3 个原生分层窗口共享宿主 Private ≈45.9 MiB、CPU≈0%、GPU 0）。
- 现有 `--process-per-site` 共享 renderer 作为迁移期间的可回退方案（`unstable_optimizations` 开关）；迁移完成的组件不再依赖它。
- 迁移顺序按“独立、低风险、可快速验证”优先：时钟（已有原生实现）→ 状态栏（纯绘制 + 点击命中）→ Workspaces（卡片/图标/菜单）→ Dock + 音乐（交互最复杂，放最后或保留最小 WebView 但按需加载并评估）。
- 每迁出一个组件都要做视觉/交互回归；只有全部常驻组件离开 WebView2 后，空闲进程树才会消失 `msedgewebview2.exe`（browser/GPU/utility/renderer），届时再测是否达到 <150 MB；若 Tauri host 本身仍超，则进一步裁剪未使用 Seelen 模块、字体/图标缓存与线程。

## 3. 设置中心重新设计（Aevora 自有）

替换 Seelen 设置界面，仅保留 7 个一级分类：

1. 外观：主题、玻璃透明度、材质降级、字体、圆角。
2. 桌面：组件布局、位置尺寸、显示规则（桌面/最大化/全屏/多屏）。
3. Dock：固定应用、运行状态、图标大小、溢出与交互。
4. 组件：可选组件启停（关闭即停止后台任务/渲染）、组件配置入口。
5. 系统：开机启动、快捷键、系统控制行为。
6. 性能：当前进程树资源、标准/节能模式、全屏降级、按需释放策略。
7. 关于：版本、项目说明、AGPL 与第三方致谢（`THIRD_PARTY_NOTICES.md`）。

- 侧边栏 + 简洁内容区；开关/滑块/下拉为主，自动保存并尽量实时预览。
- 不保留品牌首页、账户、商城、订阅等个人不使用页面。
- 设置窗口默认不存在；打开时按需创建 WebView2，关闭时销毁并确认空闲进程树回到无 WebView2 状态（或最终原生化）。

## 4. 分阶段里程碑与验收

### M0（已完成）
- Git 回滚点：`ab63a02` / 标签 `v2.0-pre-refactor-20261223`，已推送 GitHub。
- V2.0 架构审计：`docs/v2-architecture-audit.md`。
- 共享 renderer：`--process-per-site` 代码开关 + 真实构建部署；4→1 renderer，Private 642→463 MB；回归：4 组件、Wi‑Fi、控制中心、Workspaces 右键与启动、时钟菜单/日历。
- 发现待修：context-menu 关闭逻辑、启动 `0x800710DF`、WinRT 通知注册失败、`LazyRune` 启动竞态、启动线程瞬态偏高。

### M1（已完成并部署）
- 去掉启动时无条件 `init_clipboard_manager`（首次调用命令时才初始化，符合“剪贴板默认关闭、不启用不监听”）。
- 去掉 `SessionManager` 启动预热线程（本地版无云同步，按需初始化）。
- 修复 fancy-toolbar `global-mouse-move` 的 `LazyRune was not initialized` 竞态（订阅移到 lazy runes 初始化之后）。
- 完整构建（含前端）21:39 完成并部署（exit 0）。实测：进程 8 / renderer 1；WS 777.3→**723.9 MB**；Private 463.2→**396.4 MB**；PrivateWS 381.7→**312.3 MB**；主进程 Private 167.6→**66.0 MB**；启动 `LazyRune` 报错消失；控制中心触发正常（`backup/v3/v2-stage2-qs.png`）。CPU 采样 0.494% 全核（含音乐/可能鼠标活动，需静置复测）。
- 仍存问题：`0x800710DF`、WinRT 通知注册警告、context-menu 关闭逻辑；线程/句柄与 CPU 需在无输入、无音乐条件下做 5 分钟基线。

### M2（已部署 22:34，CPU/GPU 事件驱动优化）
- GPU_ARGS 去零拷贝/去 OOP 光栅化/去视频解码加速；部署后实测 Private 396.4→**352.5 MB**（20s 首次采样；30s 后续 379.8 MB，随活动波动），PrivateWS 312.3→**248.7 MB**，WS 723.9→**666.3 MB**。
- 全局鼠标跟踪仅在存在订阅者时 10 Hz 轮询；fancy-toolbar 仅在 edge/Always 隐藏策略下订阅；通知 WinRT 回退轮询 1s→5s 且 Aevora 桌面未激活时跳过。
- CPU 采样 0.352–0.606% 全核（受音乐/用户活动影响，尚未完成受控 5 分钟静置基线）。
- 待办：实现 context-menu 关闭；开始原生宿主迁移（下一个大阶段）。

### M3（已部署 23:30）
- 修复启动 `0x800710DF` 根因：BluetoothState 初始化失败不再永久缓存，改 WARN + 后台退避重试 + 命令触发重试；自订阅只注册一次。启动日志 ERROR 消失，蓝牙重新开启后设备/默认输出恢复（`耳机 (Baseus Bowie M3s)`）。
- 复测（10s）：**WS 612.6 MB / Private 336.1 MB / Private WS 227.7 MB**，8 进程 / 1 renderer，线程 302 / 句柄 4465；CPU 0.064% 全核（安静 10s 窗口，待 5 分钟基线）。
- 遗留：WinRT 通知注册警告（轮询回退）、context-menu 关闭、原生宿主迁移、设置中心重做。

### M4（已部署 08:14）
- 右键菜单：context-menu 在菜单打开期间轮询全局鼠标键/Esc，实现点击外部与 Esc 关闭（真实右键时钟菜单验证，截图 `dec24-menu-*.png`；关闭后停止轮询）；源码补充打开瞬间保护，待下次构建。
- 时钟组件移除每 60 秒壁纸读取与自定位定时器（AppData 与源码均已更新，当前运行已加载）。
- 完整构建 08:12 完成；实测 10s 安静窗口：**WS 601.9 MB / Private 337.7 MB / Private WS 247.4 MB**，线程 306 / 句柄 4465，CPU **0.107% 全核**，8 进程 / 1 renderer。
- 下一步：Aevora 自有设置中心重构（7 分类，按需 WebView 关闭释放）与原生共享宿主迁移评估；WinRT 通知警告清理。

### M5（已部署 09:17）
- 懒加载大面板关闭后 2s 销毁 WebView（quick-settings/network/bluetooth/media/calendar），apps-menu 5s；tooltip/preview/context-menu 保持 30s 复用。`libs/core` 新增 `closeOnHideDelayMs` 选项并替换全局 debounce。
- 实测快速设置面板：打开 Private 458.8 MB → 隐藏销毁后 362.7 MB（约释放 96 MB Private / 91 MB WS），窗口在隐藏 3.6s 后确认从窗口枚举消失；此前需等 30s。
- 完整构建 09:14 完成并手工部署（UAC 失败）；右键菜单 guard 已包含。
- 下一步：设置中心 7 分类重构、WinRT 通知警告、长时运行内存观察。

## 8. M8 四分类紧凑设置中心（2026-12-24 晚，已部署构建 12）

- 按最新极简设置指令压缩侧边栏为 **桌面 / 组件 / Dock / 通用** 4 类；移除大入口卡片、保存/取消按钮，改为修改后 450ms 自动保存。
- 桌面：原生 Windows 壁纸选择/预览/填充方式/恢复默认（`IDesktopWallpaper`），主题开关列表，强调色，Aevora 组件布局，旧页面链接。
- 组件：真实组件库列表，逐项启用开关与配置入口。
- Dock：复用原有配置。通用：开机启动、语言/日期、性能模式与共享渲染器/硬件加速/轮询、配置导入/导出、版本/上游信息、更多旧页面链接。
- 视觉：侧边栏 10rem/28px 项/低对比选中+强调色细线，标题 1rem/44px 顶栏；细边框紧凑列表与 168×94 壁纸预览。
- 实测：4 页渲染正常（`dec24-v3-sheet.png`）；自动保存已验证（切换“气泡”主题 1.5s 内写入 settings.json，再切回自动恢复）。
- 未完成：壁纸对话框/恢复默认真实点击验证（验证时系统锁屏）、配置导入导出对话框测试、桌面右键菜单与可视化桌面编辑模式、未实现的组件库扩展（不展示假组件）、玻璃透明度/字体/圆角变量、特殊窗口重叠问题。
- 已回退错误的设置 WebView2 环境隔离实验（关闭后进程残留）；继续使用共享 renderer。

### M6/M7 历史阶段记录
- 侧边栏改为 Aevora 7 分类：外观 / 桌面 / Dock / 组件 / 系统 / 性能 / 关于；移除 Seelen 首页、账户、逐项小组件入口，旧路由保留可访问。
- 新增 Appearance / Dock / Components / System / Performance / About 页面，桌面复用 Aevora 组件布局页；新文案使用本地 zh/en 映射，不修改非英文 i18n。
- 实测 7 个分类全部渲染（截图 `dec24-settings-sheet.png`），设置窗口打开/关闭正常；打开 Private 364.3 MB → 关闭 346.7 MB。
- 下一步：设置内容区视觉统一（极简玻璃）、外观增加透明度/玻璃/字体/圆角设置、归类旧页面、WinRT 通知警告清理。

### M7（已部署 15:05）
- 设置中心视觉统一：中性玻璃基底替代高饱和渐变，SettingsBox 细边框/无阴影/圆角，内容间距放大；桌面/系统页补充旧页面入口；WinRT 通知回退日志 WARN→INFO。
- 新发现：设置页多次打开后共享 renderer 高水位不回落（关闭后 Private 463→~480–594 MB 随设置使用）；下一步隔离设置窗口到独立 WebView2 环境并在关闭后释放。
- 新发现：归档窗口上桌面组件重叠（普通窗口 z-order 正常，疑似透明/分层窗口）；后续按窗口样式处理遮挡隐藏。

### M2（下一步）
- 定位并修复 `0x800710DF`（启动错误）与 WinRT 通知处理器警告；定位空闲 CPU 的主进程来源（测试 Windows 桌面/托盘模式对比）。
- 按组件归因 renderer/主进程内存与 CPU；修复 context-menu Esc/点击外部关闭。
- 为原生宿主迁移做接口与渲染清单（时钟→状态栏→Workspaces→Dock），先以可回退开关接入，保留 WebView 版本直到视觉/交互验收通过。

### M3–M5（原生迁移与 150 MB 目标）
- 依次原生化时钟、状态栏、Workspaces、Dock/音乐胶囊；每步部署实测并截图对比。
- 移除常驻 WebView 后确认空闲进程树无 `msedgewebview2.exe`；若 host 仍超 150 MB，继续裁剪未使用模块/资源/线程，并记录瓶颈。
- 重做 Aevora 设置中心（按需加载、关闭释放）。
- 最终性能验收：空闲 5 分钟/2 小时、音乐播放+歌词、多窗口、控制中心反复开关、全屏游戏、电池模式、睡眠唤醒、多显示器/DPI。

## 5. 原则

- 保持当前桌面布局与视觉风格；不删除已实现且有价值的功能。
- 不把 Seelen UI 完整代码/资源继续搬入；只保留实际需要的模块并逐步替换。
- 任何“已实现/已优化”都以真实构建、运行、部署与测量为依据；未验证项明确标注。
- 不使用虚假数据/按钮；系统能力受限时给出降级与 Windows 设置入口。
- 变更经 `aevora/v2.0-lightweight` 分支提交，稳定版保留回滚点与标签。

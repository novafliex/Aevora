# Aevora「Quiet Minimalism 静谧极简」设置中心接手验收报告

日期：2026-12-30（接手/验收跨 2026-12-29 夜间至 12-30 00:05）  
工作区：`D:\Software\Aevora\source`  
工作分支：`aevora/quiet-minimalism-20261229`  
被测真实二进制：`settings-evidence\quiet-takeover\runtime-final\aevora.exe`，debug profile（嵌入生产 UI `dist`），
SHA-256 `7242EB6378042578A49CA4324696BB6CA7674A460E384DB75729D436CDE878D4`；`aevora-service.exe` / `aevora-cli.exe` /
`aevora_hook.dll` 沿用同目录既有版本；`static` 348 个文件与内嵌 `SHA256SUMS` 完全一致。**未部署、未覆盖
`D:\Software\Aevora Desktop` 安装版（仍为 QA 冻结版 `99B18878…F67B`）。**

## 1. 接手快照与提交记录

- 接手前现场：`source` 有 50 个已修改跟踪文件 + 2 个新文件（`desktop_template.rs`、`DockPreview.tsx`），
  `settings-studio` 分支 `e8fbb34a2` 有 8 个未提交文件；全部先备份到
  `settings-evidence\quiet-takeover\source-snapshot\`（source patch 770KB、studio patch 37KB）。
- 提交链（均在 `aevora/quiet-minimalism-20261229`）：
  - `984c6a796` `wip(settings): checkpoint quiet minimalism and template workspace work` — 完整保留接手时的 52 个路径快照。
  - `d558ec089` `fix(settings): merge asset scope, power settings and real wallpaper dock preview` — 合入 studio 分支
    `e8fbb34a2` 中缺失的后端修复（`asset_scope.rs` 允许活动 profile 根、`aevora_system.rs` 的 `powersleep`）、
    `**/*.svg` 资源匹配、Dock 预览真实壁纸背景与状态/提示可读性。
  - `a961dbc04` `fix(template): native clock DPI scaling and compact first-run dock` — 来自 Agent B 独立 worktree
    （`aevora/template-workspace-quiet`，提交 `54258808e`，Agent 消息中的短号有笔误）：
    `native_ui/host.rs` 中 `target.SetDpi(96,96)` 解决 150% DPI 下原生时钟日期行被裁；
    `state/application/weg_items.rs` 新增 `is_explorer_item` / `fresh_dock_center`，首启 Dock 仅保留一个 Explorer 种子与
    最多 4 个 pinned 项，去重运行中的应用项。
  - `7a576f5e9` `docs(design): record Dawn UI as long-term micro-interaction reference` — 新增项目级 `AGENTS.md` 与
    `docs/aevora-design-references.md`。
  - 本报告与最终修复提交：`aevora://toolbar-items-changed` 实时同步修复、壁纸真实字节数、组件窄窗布局、
    Dock 数值单位对齐、组件形态预览、宽高比标注等（见 git log 最新一条）。
- `settings-studio` 8 个未提交文件审阅结论：`WallpaperSection.tsx` 的 `systemWallpaper` 已存在于 source；
  `DockPreview.tsx` 的真实壁纸/提示样式已合入并保留 source 较新的动态缩放与 compact 逻辑；`navigation`/`global.css`/
  `aevora.module.css` 等 source 21:08 版本更新（Quiet Minimalism 最终版），未用旧版覆盖；8 个文件原样保留在
  `settings-studio` 未动。Agent B 的修复通过独立分支合并，未破坏其成果。

## 2. 启动阻塞根因与隔离验收方案

- 发现的真实不一致：
  1. 计划任务 `\Aevora\Aevora Service` 的 Action 指向 `settings-evidence\runtime-quiet\aevora-service.exe`（旧测试目录），
     而非正式安装目录 `D:\Software\Aevora Desktop`。`startup::launch_service` 校验任务路径与当前程序目录一致，
     不匹配时无法通过计划任务启动服务，导致 CLI `settings` / 真实设置窗口等待 `.studio` 超时。
  2. 服务被旧任务拉起时会从旧目录启动旧 `aevora.exe`，且通过 `explorer.exe` 启动会丢失 `AEVORA_*_DIR` 隔离环境变量，
     曾污染默认配置（已确认默认配置未再改动，见第 6 节）。
  3. 早期隔离运行目录 static 多一层嵌套或残留 `fliex/qrc2lrc.exe`，触发 `Checksums does not match` 完整性拒绝；
     已改为严格按内嵌 `SHA256SUMS` 布置 348 个 static 文件。
- 本次处理：备份计划任务 XML 与原始 `runtime-quiet` 到 `quiet-takeover\backup\`；在隔离 profile
  （`quiet-takeover\fresh-run`、`final-run`）与 `runtime-quiet` 同一路径临时部署测试二进制（任务无需改动即可匹配），
  完成后已把 `runtime-quiet` 恢复为原始文件，任务保持原状。**非管理员执行 `Set-ScheduledTask` 返回“拒绝访问”，
  因此未强制修改系统任务；正式修复需管理员 PowerShell 执行：**
  ```powershell
  $a = New-ScheduledTaskAction -Execute 'D:\Software\Aevora Desktop\aevora-service.exe' -Argument '--startup'
  Set-ScheduledTask -TaskName 'Aevora Service' -TaskPath '\Aevora\' -Action $a
  ```
- 实机启动结果：隔离 profile 全新启动时 `desktop-v1.done`/`mode`=1、自动切到 Aevora 桌面，Tauri 真实设置窗口
  `.studio` 正常加载，服务与 IPC 就绪，无超时/无默认配置写入；正常 `aevora-cli quit` 后 app 与 service 均退出（0 进程）。

## 3. 实机验收结果（真实 WebView2 + 真实 Windows 状态）

| 项目 | 结果 | 实测证据 |
| --- | --- | --- |
| 原生时钟日期（150% DPI） | 通过 | PrintWindow 630×192：`00:01` + `12月30日 星期三` + 左侧红条，日期完整；`shots\final-clock-printwindow.png` |
| 首启 Dock 去重 | 通过 | `fresh-run/data/data/seelen-weg/state.yml`：pinned=true 仅 `File Explorer.lnk` 与 Chrome；`explorer.exe` fallback 不再重复；运行应用各 1 个；无重复 Explorer |
| 首启默认模板/工作区 | 通过 | `aevora-layouts.json` active=`aevora-signature`（原生时钟实例）；2 个真实「工作区」Tauri 窗口；`final-run` 干净重建同样生效 |
| 新手引导与路由 | 通过 | 3 步文案/按钮正常、跳过写入 `onboardingDone=true`；6 路由 `/desktop /components /dock /appearance /interaction /system` 真实渲染；无 pageerror/console error/横向溢出 |
| 桌面多屏预览 | 通过 | 真实屏幕列表 `显示器 1 · 2880×1620 · 16:9`、`显示器 2 · 2560×1440 · 16:9（主屏）`；切换选择后预览与壁纸名称更新；预览属性使用对应屏幕比例 |
| 真实壁纸目标隔离 | 通过 | 在设置 UI 选择显示器 1（次屏）→「更换」真实文件对话框选择 `C:\Windows\Web\Wallpaper\Windows\img0.jpg` → `IDesktopWallpaper` 回读：次屏变为 img0.jpg 且 `restore=true`，主屏仍为 `E:\Media\Assets\Wallpapers\【哲风壁纸】冷峻氛围-暗黑风格.jpg`；UI 恢复后次屏回到原 `Shift-…-3.jpg`，主屏全程未变（`shots\real-light-desktop-wallpaper-*.png`） |
| 桌面模板动作 | 通过 | 保存当前布局 → `desktop-user-v1.json` 且 status `{saved:true}`；清空 → `undo:true`；撤销/载入已保存/应用默认布局均真实调用后端成功，最终回到含 Native Clock 的 Signature 布局 |
| Dock 预览与真实 Dock 一致性 | 通过 | 预览高度稳定 `127.99px`≈128px，背景真实壁纸 `naturalWidth=3840`；图标大小 42→43：预览图标 33.6→34.39、双屏真实 Dock `.weg-item` 42→43、间距 8 不变、`settings.json` 已保存，提示同步更新，随后还原；圆角 18→19：预览与双屏真实 Dock CSS 变量均 18→19；背景不透明度 86→84：预览 alpha 与真实 Dock `color-mix 84%` 同步；材质 玻璃→纯色：预览 alpha 0.94、真实 Dock 变量 94% 同步；媒体圆角 18→17 时 Dock 圆角保持 18（独立配置）；全部还原 glass/18/86/18（`shots\real-light-dock.png`、`real-light-dock-final.png`） |
| 组件页 | 通过 | 横向展示 80px 行、真实形态预览（工作区/工具栏/Dock/壁纸/便签/待办/月历/性能/专注）；停用工作区后 `settings.json` 中 2 个实例完整保留、真实桌面「工作区」窗口 2→0，重新启用 0→2；新建工作区 2→3 并真实出现第 3 个窗口、改名「验收工作区」落盘、删除后回到 2 实例 2 窗口；窄窗（517px）预览已改为独立行，无重叠 |
| 外观页 | 通过 | 强调色 #e05252→#5c8bd6→还原；glassOpacity 100→95→还原；panelPreset glass-dark→minimal-flat→还原；glassMaterial glass→solid→还原；panelOpacity 76→74→还原；panelBlur 18→17→还原；预览底色深灰/中性/浅灰切换；实时写入 `aevora-appearance.json` 与 CSS 变量 |
| 交互页 | 通过（含新修复） | 快捷控制展开真实懒加载；快捷项「移动热点」开关写入 `data/seelen-quick-settings/quick-settings.json` 并还原；状态栏入口显示蓝牙后 `seelen-fancy-toolbar/state.yml` 与双屏真实工具栏立即新增 `@seelen/tb-bluetooth-popup`（修复前不实时刷新，现通过内部 Tauri 事件直接下发），关闭后双屏恢复；「切换到工作区 1」清除后 UI 显示未设置、持久化后恢复默认回到 Alt+1；高级窗口管理确认框取消后保持默认关闭，不接管原生窗口 |
| 系统页 | 通过 | 「立即备份」生成 v1 归档；目录 IPC 返回 profile 根；4 类非法导入（缺字段 `{}`、坏 JSON、版本 999、类型错误）全部拒绝，`settings.json` SHA-256 不变且不产生新备份；UI 修改日期格式后恢复备份成功还原；「恢复默认」真实回到默认日期格式且产生事务备份；原生导出对话框自动保存 5636 字节 JSON 并可解析；完成闭环 |
| 重启恢复 | 通过 | 设置 深色 + 钢蓝 + 跳过引导后正常退出，重新启动同一 profile：`.studio` 加载、`data-aevora-theme=dark`、`--aevora-accent=#5c8bd6`、无引导弹窗；验证后还原 light/#e05252 |
| 资产作用域修复 | 通过 | 修复后本轮真实运行日志无 `asset protocol not configured to allow` 错误（此前 21:15 运行对迁移后的 `start_menu.svg` 等报错）；SVG/ICO 图标正常 |

主要实机截图：`settings-evidence\quiet-takeover\shots\final-{light,dark}-{desktop,components,dock,appearance,interaction,system}.png`
（真实窗口 1056×674 CSS、DPR 2.2）、`real-light-*`（DPR 1.65 / 1055×673 CSS）、`real-narrow-*`（517×698 CSS 窄窗）、
`final-onboarding.png`、`final-clock-printwindow.png`；详细 DOM 度量在 `final-visual.json`、`final-run` 数据目录。

## 4. 本轮修复的真实问题

1. **P1 状态栏/快捷控制修改不实时生效**：`state_write_toolbar_items` 调用 `emit_to_webviews("aevora://toolbar-items-changed", …)`，
   但该内部事件未声明为公共事件，`emit_to_webviews` 只向 EVENTS_HUB 发布而不发送旧版 Tauri 事件，工具栏前端 `listen()` 永远收不到。
   修复：`src/background/state/mod.rs` 直接用 `get_app_handle().emit_str(...)` 下发内部事件；实机双屏验证已实时更新。
2. **P1 首次启动原生时钟日期缺失**：150% DPI 下 Direct2D RenderTarget 使用系统 DPI 又乘 `dpi_scale` 二次放大，日期区落在窗口外；
   Agent B 在 `native_ui/host.rs` 固定 `target.SetDpi(96,96)`，PrintWindow 已验证时间/日期/红条完整。
3. **P1 首启 Dock Explorer/运行应用重复**：旧逻辑 `truncate(4)+prepend` 可能超出上限且未识别 Explorer 多身份；
   Agent B 在 `state/application/weg_items.rs` 增加纯函数去重与首启分支，已实机验证 pinned 仅 1 个 Explorer。
4. **P1 迁移 profile 后 SVG/ICO 资源被 Tauri asset scope 拒绝**：合入 studio `asset_scope.rs` 先允许活动 data/cache 根目录
   （敏感子路径仍被 forbid 优先拦截），并补充 `**/*.svg`/`**/*.ico`；真实隔离运行无 asset 报错。
5. **P2 组件窄窗预览覆盖文字**：≤560px 改为「预览+开关一行、信息独占下一行」，517px 真实窗口无重叠。
6. **P2 Dock 数值框 `px` 被 InputNumber 最小宽度覆盖遮挡**：调整网格列为 40px/72px/18px、覆盖 min-width、固定单位列；窄窗与宽窗 `px` 完整可见。
7. **P2 组件预览过于单一**：为工具栏、壁纸管理器、便签、待办、日历、性能、专注增加按真实形态比例绘制的轻量纯 CSS 预览（无新依赖、无动画/无假数据）。
8. **P2 Dock 预览舞台缺少真实桌面背景、提示可读性弱**：增加真实壁纸背景（可失败降级）与半透明黑底状态/提示，保持 128px 稳定高度。
9. **P2 其他补齐**：`aevora_wallpaper_get` 返回真实文件字节数；桌面显示器选项与单屏信息显示简化宽高比；`aevora_system.rs` 支持 `powersleep` 系统设置入口。
10. **Dawn UI 长期参考规范**：写入 `AGENTS.md` 与 `docs/aevora-design-references.md`（先判断真实需求、不整体引入、只借原理、真实业务状态、
    性能约束、Windows 原生优先、引用源码前查许可证并保留声明），本次未引入任何 Dawn UI 代码或依赖。

## 5. 测试、构建与性能

- 本轮复跑（最终代码）：`npm run type-check` 0 errors / 0 warnings；`npx oxlint --deny-warnings` 通过；
  `npm test` 171 + 38 通过 0 失败；`npm run build:ui -- --production` 通过；
  `cargo test --offline --locked -j 2 -p seelen-ui --bin aevora` **279 passed / 0 failed / 1 ignored**（含新增 3 个首启 Dock 测试及
  `asset_scope`/`config` 归档测试）；debug 原生构建通过（8m49s）。日志：`quiet-takeover\logs\`。
- 性能（debug 构建 + 生产 UI，隔离 `final-run`，Aevora 桌面 + 2 工作区 + 双屏 Dock/工具栏，无设置窗口为基线）：
  - 桌面空闲（启动后 16 进程 / 13 WebView2 / 8 renderer，1 GPU）：45 秒采样 7 个完整 delta 样本，Private 693.6–697.0 MB
    （均值 695.4），WS 1395.0–1397.6 MB（均值 1396.1），线程 505–517，句柄 7598–7634，CPU 均值 **0.233%**（全 22 逻辑核），
    GPU 利用率计数器不可用（记 0 为未知）、GPU 进程内存计入完整进程树；磁盘读写约 34 KB/s。
  - 打开设置：17 进程 / 14 WebView2 / 9 renderer，Private 1120.6 MB（+191 MB）、WS 1833.8 MB（+286 MB）、句柄 7769。
  - 通过 WM_CLOSE 关闭设置：+8 s Private 861.4 MB、WS 1516.8 MB；+33 s Private 736.4 MB、WS 1413.4 MB；
    其后 renderer 进程退出，回到 16/13/8，Private 700.9 MB、WS 1394.5 MB、线程 559、句柄 7703——无永久累积。
    注：debug 构建下设置的隐藏 WebView2 renderer 释放约 1–2 分钟（之前 release QA 实测 5–30 秒）；内存立即下降，进程最终退出。
  - 以上为 debug profile 数据，绝对值高于 release（release QA 基线 Private 565 MB/WS 1149 MB/CPU 0.092%），
    不可直接当生产发行性能；**发布前需重编 Release 并复测**。本轮未启动 Release 构建（避免 20+ 分钟重型构建影响现有环境）。
- 本轮浏览器 Mock 证据（此前 Codex 阶段）：`matrix.json` 156 场景（1920×1080/2560×1440/3840×2160 多 DPI + 窄窗）0 错误；
  属模拟浏览器证据，不等同真实系统 DPI 扫描。

## 6. 环境恢复、系统限制与未验证项

- 已恢复：`runtime-quiet` 恢复为接手前原始目录；最终测试构建单独保存在 `quiet-takeover\runtime-final`；
  默认用户配置（`%APPDATA%\com.novafliex.aevora`）与接手前备份逐文件哈希一致，无 `desktop-v1.done/mode` 污染；
  `D:\Software\Aevora Desktop` 未改动（`99B18878…F67B`）；无 Aevora/服务残留进程；默认配置无任何变化。
- **计划任务限制**：`\Aevora\Aevora Service` 仍指向 `settings-evidence\runtime-quiet\aevora-service.exe`（接手前状态）。
  当前用户权限执行 `Set-ScheduledTask` 被拒绝（未绕过权限/未请求 UAC）。需管理员执行第 2 节命令将其指向正式安装目录。
- **未执行/需补测**：
  1. 快捷键真实录入（`RequestToUserInputShortcut` 抢占全局键盘）与冲突弹窗自动验证未执行；已验证已有快捷键清除/恢复默认及代码逻辑/单测。
  2. 真实 100/125/150/175/200% 系统 DPI 与 1920×1080/2560×1600 等硬件组合未逐一实机扫描（仅 mock 矩阵 + 当前双屏 165%/220%）。
  3. Windows 原生桌面右键/终端/刷新、窗口贴靠、原生系统设置窗口实际打开（`powersleep` 入口仅补后端并验证按钮）本轮未重复触发；此前 QA release 已验证原生右键。
  4. Release 原生构建、安装包、安装/升级/卸载恢复未执行；当前被测为 debug + 生产 UI。
  5. 全屏游戏/视频/办公场景专项采样未做（本轮 idle 采样时后台有用户 Chrome/ChatGPT 等）。
  6. settings-studio 分支 8 个未提交改动仍保留未合并（仅在 source 合入适用的修复，不覆盖其工作树）。

## 7. 结论

当前版本的功能闭环、真实设备交互、显示/布局、配置归档与恢复、Dock 一致性、首启模板和性能释放均已达到可日常使用的
验收标准；在 **Release 重编并修复计划任务路径** 后可作为正式版本定版。证据索引：
`D:\Software\Aevora\settings-evidence\quiet-takeover\`（`shots\`、`perf\`、`logs\`、`backup\`、`runtime-final\`、`source-snapshot\`）。

# Aevora 品牌规范与许可（Brand & Licensing Specification）

- 文档版本：1.1（2026-12-21）
- 适用仓库：`D:\Software\Aevora\source`，分支 `aevora/brand`
- 上游基线：Seelen UI `2.8.13`（https://github.com/eythaann/Seelen-UI ，上游提交 `f3b80ed`）
- 项目许可证：AGPL-3.0-or-later（根目录 `LICENSE` 为上游原始 AGPL-3.0 文本，保留不变）

## 1. 正式声明（必须原样保留）

> Aevora is an independently maintained derivative of Seelen UI, developed and maintained by Fliex. It introduces redesigned interfaces, enhanced desktop interactions, developer workspaces, and AI-oriented productivity features.
>
> Aevora is not affiliated with or endorsed by the original Seelen UI project.

中文说明：Aevora 是由 Fliex 发起并维护的独立衍生项目，不是 Seelen UI 官方版本，也不代表原项目或 Seelen Corp.。Aevora 继承上游许可证，不把上游代码、素材或第三方作品声称为 Fliex 独立原创。

## 2. 上游署名、版权与许可证

| 项目 | 内容 |
| --- | --- |
| 上游项目 | Seelen UI — https://github.com/eythaann/Seelen-UI |
| 上游基线版本 | `2.8.13`（上游提交 `f3b80ed`，完整历史保留在 `source/.git`） |
| 上游版权 | Copyright © 2024 eythaann and Seelen UI contributors |
| Aevora 修改版权 | Aevora modifications © 2026 Fliex |
| 根许可证 | AGPL-3.0-or-later；`LICENSE` 与上游一致，未删除/替换任何条款 |
| 工作区/根 `package.json` | `"license": "AGPL-3.0-or-later"` |
| `src/Cargo.toml` | `license = "AGPL-3.0-or-later"`，`authors = ["eythaann", "Fliex"]`，`repository` 仍指向上游仓库（署名与来源用途） |
| `libs/core/package.json` | 上游继承字段为 `"license": "AGPL-3.0-only"`（与根 AGPL-3.0-or-later 存在声明差异；见第 8 节待办） |
| 其他第三方作品 | 见 `THIRD_PARTY_NOTICES.md` 与 `src/static/fliex/qrc2lrc-LICENSE`（MIT，© 2026 jkbhuan） |

**署名要求**：任何发布、分发、安装包、关于页面、README 或文档都必须保留：上游项目名称、链接（https://github.com/eythaann/Seelen-UI）、上游版权声明、AGPL-3.0-or-later 许可证文本以及 Aevora 的独立衍生声明。不得暗示 Seelen UI 官方、Seelen Corp. 或上游作者为 Aevora 背书。

如未来公开分发安装包或可执行文件，应按 AGPL-3.0-or-later 向接收者提供对应完整源码（含本仓库修改与构建材料）、许可证文本及第三方声明；不得只分发二进制而不提供源码获取方式。

## 3. 修改事实与日期

修改时间：**2026-12-20 至 2026-12-21**。修改者为 **Fliex**（项目发起与维护）与 **OpenCode**（实现协助）。实现记录见 git 历史、`docs/modified-files.md` 与 `fliex/README.md`。

### 3.1 上游基线之后的主要提交（截至 2026-12-21 审计时）

| 提交 | 摘要 | 性质 |
| --- | --- | --- |
| `0a00a44` | Brand Aevora derivative, local-only services and independent UI assets | 品牌字符串、翻译、图标/安装器素材、本地服务关闭、路径覆盖、设置页本地化 |
| `de3056f` | Implement Dock V2 capacity, persistent width and window lifecycle reconciliation | Dock V2 动态容量、滚动箭头、持久化宽度、图标生命周期重建 |
| `6266322` | Restore popup readiness and expose hidden music player recovery | 弹窗就绪恢复、隐藏音乐播放器重新显示入口 |
| `b096c42` | Add configurable Dock max-visible apps and polish capacity rail | Dock 最大同时可见应用数（8/10/12/14 等）可配置与箭头轨道打磨；构建/部署脚本更新 |
| `d774cae` | Finish Aevora CLI art and workspace build/deploy scripts | CLI ASCII 标识 Aevora 化、本地打包配置、清理首页已弃用的上游商店/新闻查询组件 |

> 说明：任务交接时提到的核心品牌/Dock 提交为 `0a00a44`、`de3056f`、`6266322`；在本次文档审计期间上游分支又出现了 `b096c42`、`d774cae`（并存在未提交的工作区改动，例如 `src/background/cli/uri/mod.rs` 对 `fliex-local` 禁用官方资源下载）。后续提交可能继续增加文件，实际以 `git log f3b80ed..HEAD` 与 `docs/modified-files.md` 为准。

### 3.2 更早的 FLIEX 本地功能修改（上游基线 `f3b80ed` 之后、`0a00a44` 之前）

`84e285d`、`cf6139d`、`592135a`、`eacadb1`、`16778a3`、`cde07e3`、`9e730c5`、`864dbf1`、`1a4776b`、`33424c3`：桌面性能与捕获压力优化、工具栏精简、媒体操作拆分、空闲工作挂起、响应式玻璃菜单、按需开始菜单、原生 WebView2 闲置内存策略、桌面组件存档、Aevora 品牌 opt-in 等。这些同样属于 Aevora 相对上游的修改，版权归修改者与上游共同所有，不得把上游原有代码声称为 Fliex 独立原创。

### 3.3 本地衍生版行为声明

使用 `fliex-local` 特性构建的 Aevora 本地版本：

- 不使用官方代码签名/发布证书，不校验官方 minisign 更新签名（改用内嵌 SHA-256 清单校验静态资源）；
- 不检查/安装官方更新（`check_for_updates` 直接返回 `None`）；
- 不向官方遥测端点上报；
- 不使用官方账号登录/会话服务与云备份同步；
- 不连接 Discord RPC；
- 不轮询官方资源商店更新，也不在设置 UI 提供商店发现/评价入口；
- 将资源 URI 下载限制为本地构建不允许（见未提交的 `fliex-local` 门控）；
- 更新方式为本地重新编译/重新部署，而非官方更新服务。

## 4. 品牌字符串 vs 内部标识

原则：**用户可见品牌字符串统一为 Aevora；内部技术标识默认保持上游值**，避免破坏单实例、开机任务、现有配置/数据、IPC、插件资源、签名与卸载逻辑，并避免未经用户确认的高风险变更。

### 4.1 用户可见/品牌字符串（Aevora 化）

| 位置 | 当前值/处理 |
| --- | --- |
| 产品名 | `Aevora`（`src/tauri.conf.json` `productName`、窗口/设置导航、安装器、应用清单 DisplayName） |
| 口号 | `Redefine Your Desktop.` / `重新定义你的桌面。` |
| `package.json` | `name: "aevora"`，`description: "Aevora — Redefine Your Desktop. Independently maintained derivative of Seelen UI."`，`author.name: "Fliex"`，关键词含 `aevora` 与 `seelen-ui`（用于溯源关键词） |
| Tauri bundle 元数据 | `publisher: "Fliex"`，`copyright: "Copyright © 2024 eythaann and Seelen UI contributors. Aevora modifications © 2026 Fliex."`，`shortDescription` / `longDescription` 为 Aevora 文案，`startMenuFolder: "Aevora"`，`.slu` 关联名 `aevora.file` / 描述 `Aevora File` |
| Appx 清单 | `DisplayName` / `PublisherDisplayName` / `VisualGroup` / CLI/Service 显示名改为 Aevora / Fliex / `Aevora Terminal Tools` / `Aevora Service`（Identity 与 Protocol 仍保留上游标识，见 4.2） |
| 安装器 | 安装器/卸载器图标与侧栏图为 Aevora 原创素材；完成页链接为上游 Seelen UI 署名；默认安装目录 `${MANUFACTURER}\${PRODUCTNAME}`（Fliex\Aevora）；卸载显示名 Aevora |
| 设置页 | 导航标题 `Aevora`；首页品牌卡片（SessionView 本地化为 Aevora 介绍）；关于页分组 `Aevora`；欢迎弹窗改为 Aevora 介绍并移除商店评价提示；移动/桌面端启动页使用 Aevora 标志 |
| 原生/CLI/日志 | `Aevora` CLI 名称、服务显示名 `Aevora Service`、日志文件名 `Aevora.log` / `Aevora Service.log`、启动/退出日志、背景窗口标题 `Aevora Background Window`、服务关闭窗口标题 `Aevora Service Shutdown Window`、HTTP API 页面 `Aevora - HTTP API`、`slu` ASCII 图标识 `Aevora` |
| 翻译 | 背景/设置/组件/主题/设置组件描述中的品牌词批量替换为 Aevora（仅替换品牌词，不改键名和技术标识）；英文与简体中文设置文案补充 Aevora 来源/非官方/本地构建说明 |
| 素材 | `src/static/icons/app/*`、`src/static/icons/setup/*`、`src/ui/react/settings/public/logo.svg` 与 `company_logo.svg` 全部替换为独立原创 Aevora 标志 |

### 4.2 内部技术标识（有意保留上游值）

| 标识 | 当前值 | 原因/状态 |
| --- | --- | --- |
| Tauri 应用标识 | `com.seelen.seelen-ui` | 保持现有 WebView 配置目录与 `%APPDATA%`/`%LOCALAPPDATA%` 数据路径，属高风险迁移，需用户确认 |
| 可执行文件 | `seelen-ui.exe`、`slu.exe`、`slu-service.exe`、`sluhk.dll` | 任务、注入、脚本、服务调用与用户快捷方式兼容；改名需完整迁移方案 |
| 包名/Cargo crate | `seelen-ui`、`seelen-core`、`slu-ipc`、`slu-utils`、`@seelen-ui/lib`、`@seelen/*` 组件 ID | 内部库名、IPC 与资源 ID 兼容 |
| IPC 命令/事件/协议 | 全部 `SeelenCommand` / `SeelenEvent` / `slu_*` 等 | 前后端契约与插件 API 兼容 |
| 开机计划任务 | 任务路径 `\Seelen\`，任务名 `Seelen UI Service`（兼容旧任务 `Seelen-UI`） | 当前运行任务仍被官方/FLIEX 共用，重命名属高风险待确认 |
| 注册表 | `HKCU\Software\Seelen\Seelen UI`、`HKCU\Software\Seelen UI\Analytics`、`HKLM\Software\Seelen\Seelen UI` | 安装位置、安装器语言、遥测安装 ID 的既有位置；迁移需确认 |
| 单实例互斥量 | 主程序 `Local\Seelen-UI-Instance-{session_id}`；服务 `Local\Seelen-UI-Service-Instance-{session_id}` | 与官方/FLIEX 共存约束相关，改名必须成组评估 |
| 日志/数据目录 | `%LOCALAPPDATA%\com.seelen.seelen-ui\logs`、`%APPDATA%\com.seelen.seelen-ui`、`%LOCALAPPDATA%\com.seelen.seelen-ui` | 沿用现有数据；日志文件名已改 Aevora，目录名保留 |
| 深链协议 | `seelen-ui.uri` | 安装器、清单与 CLI 解析共用；改名会破坏已有链接与账号回调兼容 |
| 文件关联 | `.slu`（关联宏名 `aevora.file`，清单内 `seelen-ui.file`） | `.slu` 资源格式与既有用户文件兼容；清单内关联名仍保留上游标识 |
| MSIX/Appx 标识 | `Name="Seelen.SeelenUI"`、`Publisher="CN=7E60225C-94CB-4B2E-B17F-0159A11074CB"`、AUMID `Seelen.SeelenUI_p6yyn03m1894e!App` | 与上游开发证书/MSIX 身份绑定；独立签名与发布前必须重做 |
| 窗口类名/内部符号 | `SeelenBackgroundWindow`、`SeelenServiceShutdownWindow` 等 | 内部窗口类与消息约定 |
| 资源/插件命名空间 | `@seelen/...`、`seelen-*` 插件 ID、`fliex` 自定义组件目录 | 兼容内置主题/组件/用户已有配置 |
| 自定义构建特性/目录 | Cargo feature `fliex-local`、`fliex/` 目录、暂存目录 `fliex/` 前缀 | 本地构建脚本与上游分支区分使用 |

> 完整审计表见工作区 `docs/brand-audit.md`。任何将 4.2 中标识改为 Aevora 独立值的工作都必须先完成 `docs/migration-plan.md` 中的数据备份、验证与回滚方案并获得用户明确确认。

## 5. 素材授权状态

### 5.1 Aevora 原创品牌素材（可随 AGPL 项目分发）

由 `D:\Software\Aevora\tools\generate_brand_assets.py` 从零绘制生成（不包含上游 Seelen UI logo 矢量或位图图形），生成以下文件：

- `src/static/icons/app/`：`icon.svg`、`icon.ico`、`16x16.png`、`24x24.png`、`32x32.png`、`48x48.png`、`64x64.png`、`128x128.png`、`128x128@2x.png`、`256x256.png`、`512x512.png`
- `src/static/icons/setup/`：`installer.svg`、`uninstaller.svg`、`installer.ico`、`uninstaller.ico`、`banner.png`、`banner.bmp`
- `src/ui/react/settings/public/`：`logo.svg`、`company_logo.svg`（与主标志一致）

设计为深色圆角玻璃砖上的极简几何 “A” 标记（暖白左腿、冷白右腿、长春花蓝横杠），安装器横幅为深色 Bento 细线 + 标记 + `AEVORA` 字标。上游 Seelen UI 图标在这些路径已被替换；历史提交中仍保留上游原图，仅用于许可溯源。建议在版权声明中注明 Aevora 图标/横幅由 Fliex 项目原创生成。

### 5.2 字体

`generate_brand_assets.py` 在生成安装器横幅 `banner.png` / `banner.bmp` 时仅**渲染时**调用本机 Windows 系统字体 `C:\Windows\Fonts\segoeuib.ttf` 与 `segoeui.ttf`（Segoe UI）绘制 `AEVORA` 与口号。**仓库不包含、不复制、不再分发任何字体文件**；生成的横幅图片是位图成品，按原创品牌素材随项目分发。若未来在其他系统重建素材，需确保目标系统具备可合法使用的字体，或替换为开源字体并保留其许可证。

### 5.3 上游 Seelen UI 素材

除 5.1 明确替换的 Aevora 图标/横幅/设置页标志外，其余静态素材（如 `src/static/icons/*.svg` 桌面/开始菜单/回收站/音乐占位图标、`documentation/images/*` 上游截图与徽章图、内置主题/组件/插件视觉）仍来自上游 Seelen UI，继续受 AGPL-3.0-or-later 约束并保留上游署名。新版 README 不再引用上游 Microsoft Store / Discord / DigitalOcean 等外链徽章图，也移除了官方商店与社区链接；但 `documentation/images/` 中的上游图片仍存在于仓库历史与工作树中，对外分发时如包含应确认其属于上游项目许可范围。

### 5.4 qrc2lrc 第三方程序（MIT）

`src/static/fliex/qrc2lrc.exe`（QQ 音乐 QRC 转 LRC 辅助程序）按 MIT 许可证分发，`src/static/fliex/qrc2lrc-LICENSE` 保留原文：

- MIT License，Copyright (c) 2026 jkbhuan；
- 分发二进制时必须随附版权声明与许可文本；本项目已把 `qrc2lrc-LICENSE` 与 `qrc2lrc.exe` 一起打包进 `static/fliex/`，不得删除该许可文件；
- 该程序来源/对应源码获取方式若未来公开分发需进一步核实（见第 8 节）。

### 5.5 依赖许可证

- Rust crates：`Cargo.lock` 锁定 796 个包条目（含平台特定依赖），详见 `THIRD_PARTY_NOTICES.md`；主要直接依赖为 MIT / Apache-2.0 双许可，另有 Unicode-3.0、MPL-2.0、BSD、Zlib、BSL-1.0、CDLA-Permissive-2.0 等。完整许可证文本以 crate 源内 `Cargo.toml`/LICENSE 为准。
- Node.js 依赖：`node_modules` 不随源码/二进制发布包分发；声明的许可证以 MIT/ISC 为主，另有 Apache-2.0、Apache-2.0 OR MIT、BSD-3-Clause、MPL-2.0、Python-2.0、0BSD、MPL-2.0 OR Apache-2.0 与工作区 `@seelen-ui/lib` 的 AGPL-3.0-only。打包后的前端 bundle 仍包含部分第三方运行时代码（如 React/Preact、antd、dnd-kit、dompurify、flexsearch、i18next 等），公开分发前应补充 bundle 级第三方声明。
- 运行时/构建栈：Tauri 2、WebView2（Microsoft 组件，不在仓库内打包）、Rust nightly 工具链、Node.js 等均不改变其原有许可。

### 5.6 明确不随开源/发布包分发的个人或上游敏感内容

| 内容 | 位置/来源 | 处理 |
| --- | --- | --- |
| 个人壁纸、主题、图标包、声音包、组件与布局配置 | 用户 `%APPDATA%\com.seelen.seelen-ui`；`backup/pre-aevora/appdata-*`；`fliex/desktop-widgets` | 不进入开源包/安装包，不上传 |
| 个人截图、性能采样、测试报告、脚本 | `backup/pre-aevora/reports/` | 仅本机归档，不对外分发 |
| 用户日志、凭据、会话、剪贴板历史 | `%LOCALAPPDATA%` / `%APPDATA%` | 不打包、不上传 |
| 上游开发自签名证书与口令 | `source/.cert/Seelen.pfx`、`Seelen.pfx.pwd`、`Seelen.cer`、`readme.md` | 上游开发/测试用途；**不得用于 Aevora 签名**，不得导入系统信任根或复制进发布包；未来独立证书另行决策 |
| 上游 CI/GitHub 配置 | `.github/workflows/*`、`scripts/SubmitToStore.ps1`、`scripts/bundle.msix.ts` 等 | 沿用上游，指向官方仓库/商店/签名；未授权发布前不得启用，公开前需清理或改写 |
| `fliex/upstream-dist.zip` | 上游前端构建归档（约 33 MB） | 上游 AGPL 内容的历史归档；当前构建脚本不再依赖；公开分发需确保与源码许可一致 |
| `node_modules/`、`target/`、`dist/`、`dist-custom/`、`release-local-20261221/` | 构建依赖/产物 | 不进入源码包；`release-local-20261221` 为品牌替换前的旧产物（图标仍为旧版），不得当作 Aevora 正式发布物 |

## 6. 开源发布检查清单

- [ ] 根 `LICENSE`、上游版权与 `THIRD_PARTY_NOTICES.md` 随发布包提供；
- [ ] README/关于页含两条正式英文声明与上游链接；
- [ ] 对应源码、构建脚本与依赖锁定文件可获取（AGPL 要求）；
- [ ] 完整第三方许可证文本（Rust crate、前端 bundle、qrc2lrc MIT）随二进制分发；
- [ ] 不含 `.cert`、个人数据、日志、壁纸、截图、用户配置与凭据；
- [ ] 独立应用标识、任务/服务、注册表、深链、安装/卸载行为完成迁移并经用户确认（见 `docs/migration-plan.md`）；
- [ ] 独立签名证书决策完成（不复用上游证书）；
- [ ] 安装器/卸载器不会删除或覆盖官方 Seelen UI 数据（当前因共享 `com.seelen.seelen-ui` 尚未满足）；
- [ ] 发布仓库名称、地址与发布流程获得用户明确授权（当前未授权、不创建、不上传）。

## 7. 联系与归属

- 维护者：Fliex
- 上游项目：Seelen UI（https://github.com/eythaann/Seelen-UI）
- 说明：Aevora 当前没有已授权公开的仓库或下载地址；任何以 Aevora 名义出现的官方仓库/发布页在获得授权前均不代表本项目。

## 8. 待确认高风险项与已知差距

以下项目均**需要用户明确确认或后续工作**，本次文档审计未执行任何代码/配置/系统改动：

1. **应用唯一标识**：`com.seelen.seelen-ui` → 未来 Aevora 独立 ID（如 `com.aevora.*`，待定）；影响数据目录、WebView2 配置、单实例、安装器/Appx、文件关联、深链。
2. **用户数据迁移**：`%APPDATA%` / `%LOCALAPPDATA%\com.seelen.seelen-ui` 仅复制到独立路径、绝不删除旧数据；需验证 Dock 固定项、桌面布局、QQ 音乐偏好/歌词与 WebView localStorage 持久化。
3. **任务/服务/注册表/互斥量/深链重命名**：`\Seelen\Seelen UI Service`、`\Seelen\`、`Seelen UI Service`、`HKCU/HKLM\Software\Seelen`、`seelen-ui.uri` 等；需与官方 Seelen UI 和当前 `D:\Software\Seelen UI-FLIEX` 运行版共存/切换方案。
4. **安装器/卸载器**：`installer.nsi` 当前卸载时若勾选“删除应用数据”会 `RmDir /r "$APPDATA\${BUNDLEID}"` 与 `$LOCALAPPDATA\${BUNDLEID}`，在共享 `com.seelen.seelen-ui` 时会误删官方/FLIEX 配置；`fliex/tauri.package.conf.json` 仅关闭了打包时更新产物；需要独立 bundle id 后再生成并验证本地安装包。
5. **签名证书**：本地构建无签名；不复用 `.cert/Seelen.*`；未来使用自签名开发证书还是购买代码签名证书待决策。
6. **更新服务**：`fliex-local` 保持禁用官方更新；独立更新机制（如有）需另行设计，不得指向官方源。
7. **Appx 清单**：`Identity Name="Seelen.SeelenUI"`、旧 `Publisher` CN 与 `AppxManifest.xml` 中 `seelen-ui.file` 仍未独立化；本地 `tauri.conf.json` 虽 `createUpdaterArtifacts: true`（打包配置覆盖为 false）也需在公开前整理。
8. **残留网络引用**：`slu resources translate` 仍会访问 `translate.google.com`（开发者手动 CLI 命令，非自动遥测）；HTTP API 文档页仍从 `cdn.jsdelivr.net` 加载 Scalar 脚本；`installer.nsi` 在缺少 WebView2 时按 Tauri 默认从 `go.microsoft.com` 下载引导程序；欢迎弹窗/设置中的部分旧翻译与 `src/ui/react/settings/state/session.ts` 等未使用代码仍引用官方账号概念（原生端在 `fliex-local` 已拒绝）。需要逐项确认是否移除或保留。
9. **翻译质量**：`tools/rebrand_translations.py` 仅做 `Seelen UI`/`Seelen` 等品牌词的确定性替换，非完整人工翻译；部分非拉丁语系仍保留音译/旧称或语法不自然（如阿拉伯语、日语等），英文与简体中文为主要维护语言；公开前建议人工校对品牌关键页。
10. **许可证元数据差异**：`libs/core/package.json` 声明 `AGPL-3.0-only`，根 `package.json` 与 `src/Cargo.toml` 为 `AGPL-3.0-or-later`；需确认并统一上游继承字段或明确说明。
11. **中文档与旧产物风险**：`source/release-local-20261221/` 是品牌替换前构建产物（`static/icons/app/*` 仍为旧尺寸/旧图标，未含新品牌与 THIRD_PARTY_NOTICES），不得作为当前 Aevora 品牌发布包；工作区 `runtime/` 与 `release/` 当前为空，实际运行仍在 `D:\Software\Seelen UI-FLIEX`。
12. **上游 CI/仓库文件**：`.github/workflows/*`、`scripts/*`、`CLA.md`、`CONTRIBUTING`、`SECURITY.md` 等仍为上游官方流程与链接；公开仓库前需决定保留上游归属说明或替换，且目前未授权创建/推送公开仓库。
13. **qrc2lrc 对应源码**：MIT 许可证要求随二进制保留版权与许可文本（已保留 `qrc2lrc-LICENSE`）；若公开分发，建议确认该第三方程序的源码/来源链接可提供。
14. **文档中不存在的链接**：Aevora 尚无官方 GitHub 仓库或发布页；README、设置页与文档只使用上游 GitHub 链接与本地相对路径，未编造 Aevora 链接。

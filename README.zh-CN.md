<p align="center">
  <img src="src/static/icons/app/icon.svg" width="88" alt="Aevora 标志" />
</p>

<h1 align="center">Aevora</h1>

<p align="center"><strong>重新定义你的桌面。</strong><br />
<a href="README.md">English</a> | 简体中文</p>

<p align="center">
  <a href="https://github.com/novafliex/Aevora/releases/latest"><strong>下载 Aevora 1.0.1（Windows）</strong></a><br />
  Windows 10/11 x64 · AGPL-3.0-or-later · 本地优先
</p>

> Aevora 是由 [Fliex](https://github.com/novafliex) 发起并维护的独立衍生项目，基于 Seelen UI 2.8.13。
>
> Aevora 与 Seelen UI 原项目无从属关系，也未获得其官方背书。

Aevora 是一个安静、本地优先的 Windows 桌面工作空间。**1.0.1** 版本带来 **Quiet Minimalism** 设置中心、默认的 **Signature** 桌面模板（原生时钟 + 两组工作区）、可视化桌面编辑、可选 Dock 与桌面组件，以及关闭上游遥测、云同步、账号登录和官方自动更新的本地构建模式。

![Aevora 设置中心 — 外观](docs/assets/settings-appearance.png)

## 界面截图

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/desktop-light.png" alt="桌面设置 — 浅色主题" /></td>
    <td width="50%"><img src="docs/assets/screenshots/components-dark.png" alt="组件设置 — 深色主题" /></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/dock-dark.png" alt="Dock 设置与实时预览" /></td>
    <td><img src="docs/assets/screenshots/appearance-dark.png" alt="外观设置" /></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/interaction-dark.png" alt="交互设置" /></td>
    <td><img src="docs/assets/screenshots/system-dark.png" alt="系统设置" /></td>
  </tr>
</table>

## 1.0.1 版本更新

- **更轻量的主题更新**：只有启用的主题设置、主题资源与系统颜色变化时才重建样式；日期变量按分钟边界更新，按天缓存日期名称，隐藏时暂停。
- **更可靠的 Dock 激活**：冷启动前先核对原生窗口、托盘图标与会话内常驻进程；探测失败时保守处理，重复点击合并，并更新待启动跟踪。
- **工作区添加入口修复**：支持 `host:port` 及 URL/路径形式，重试提示只关联失败的操作。
- **可选桌面组件刷新**：便签、日历、待办、性能监视与专注计时组件使用更新后的库重新构建。

## 1.0.0 版本亮点

- **Quiet Minimalism 设置中心**：桌面、组件、Dock、外观、交互、系统六个聚焦页面；侧边栏品牌区与导航对齐；浅色 / 深色 / 跟随系统主题；自动保存。
- **Signature 默认桌面**：左上角原生时钟具备大号时间、红色强调条和完整英文日期（例如 `Sunday, 20 December 2026`），搭配上下两组工作区（上 3 下 4），按分辨率与 DPI 相对缩放。升级时保留已有壁纸、布局、工作区与 Dock 配置。
- **真实状态联动**：按所选显示器预览壁纸；Dock 预览与真实 Dock 保持一致；组件启用/停用保留实例；可搜索组件库、工作区管理，以及配置归档 / 导入 / 导出 / 重置。
- **全新品牌标识**：拆分拱形与圆点标志统一用于设置中心、托盘、安装包、可执行文件与启动资源，产品版本统一为 `1.0.1`。

## 功能概览

| 模块                | 实际能力                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **设置中心**        | Quiet Minimalism 设置外壳，包含桌面、组件、Dock、外观、交互、系统六个页面；自动保存；浅色 / 深色 / 跟随系统；侧边栏品牌区与导航对齐。     |
| **默认桌面**        | 首次启动启用 Signature 模板：英文完整日期原生时钟、两组工作区，适配不同分辨率与 DPI；已有用户可继续使用原有布局。                         |
| **组件**            | 可搜索组件库、真实形态预览、启用/停用开关、实例数量、编辑位置入口与工作区管理器。                                                         |
| **外观与壁纸**      | 主题与强调色、Aevora 卡片玻璃透明度实时调节（40–100%）、原生 Windows 壁纸选择与按显示器预览、填充模式、备份与恢复。                       |
| **桌面布局编辑**    | 右键桌面打开 Aevora 菜单；可视化编辑模式支持拖动/缩放组件、8px 网格与边缘吸附、对齐参考线、撤销/重做、恢复默认、隐藏组件及持久化布局覆盖。 |
| **可选组件**        | 安装包内置便签、待办清单、性能监视和专注计时；默认关闭，可在 **设置 → 组件** 启用。同名用户组件优先于内置组件加载。                        |
| **Dock 与桌面外壳** | 兼容 Seelen UI 的 Dock、工具栏、媒体与窗口管理资源；包含 Aevora 的 Dock 动态容量/溢出、自动隐藏恢复与桌面组件层级修复。                    |
| **本地独立运行**    | `fliex-local` 发布构建关闭上游遥测、云备份、账号登录、Discord RPC、官方更新检查与官方资源商店下载。                                        |
| **资源系统**        | 组件、主题、插件、图标包与壁纸沿用 Seelen UI 资源模型（`@username/resource`），兼容已有资源与配置。                                        |

### 插件管理

在 **设置 → 插件管理** 中按名称、说明或 ID 搜索。工具栏和 Dock 插件可以放在左侧、中间、右侧，选择“不显示”即可移除入口并保留插件。窗口管理器每次只选一个默认布局，各工作区和显示器的单独设置仍然优先。组件关闭时可以提前配置，重新启用后生效。

### 可选桌面组件

| 组件         | 说明                                               |
| ------------ | -------------------------------------------------- |
| **便签**     | 自动保存标题与正文，也可按 Ctrl+S 立即保存。 |
| **月历**     | 选择日期后可在下方记录一条日程。清空文字即可移除日期标记。 |
| **待办清单** | 回车添加，点击勾选，支持编辑和撤销本次打开后最近 20 次删除。 |
| **性能监视** | 按系统事件更新 CPU 和内存，分别提示数据是否可用。 |
| **专注计时** | 专注 25 分钟、休息 5 分钟。重启恢复进度，按完成日期统计当天次数。 |

数据保存在本地。如出现“保存失败”，可直接点击重试。读取失败时会保留原文件并暂停编辑，修复文件后可点击重新读取。

<p>
  <img src="docs/assets/widget-performance.png" width="300" alt="性能监视组件" />
  <img src="docs/assets/widget-focus.png" width="300" alt="专注计时组件" />
</p>

## 与 Seelen UI 的关系

Aevora 是**独立衍生项目**，不是 Seelen UI 官方发行版。项目保留上游 Git 历史、AGPL 许可证、版权声明和第三方署名。

- **上游基线：** Seelen UI 2.8.13（上游提交 `f3b80ed`）。
- **Aevora 新增 / 修改：**
  Quiet Minimalism 设置中心、Signature 默认桌面模板、玻璃透明度、原生桌面右键菜单与可视化编辑、壁纸备份/恢复、可选桌面组件、本地构建门控、Dock/媒体修复、拆分拱形与圆点品牌标识、文档与打包清理。

## 安装

- **安装包：** [Aevora 1.0.1（Windows x64）](https://github.com/novafliex/Aevora/releases/latest)（未签名构建）。
- **系统要求：** Windows 10/11 x64 与 Microsoft Edge WebView2 Runtime。
- 默认安装到 `Fliex\Aevora Desktop`；服务使用 `\Aevora\Aevora Service`；设置入口 `aevora://settings`。
- 启动前请退出旧版 Aevora 与 Seelen UI。默认保持 Windows 桌面；可用托盘菜单、`aevora-cli desktop aevora` 或 `aevora-cli desktop windows` 切换，用 `aevora-cli settings` 打开设置。
- 卸载会保留用户配置，已有配置不会自动迁移；详见[路线图](docs/roadmap.md)。

## 从源码构建

### 前置要求

- Windows 10/11 x64 与 WebView2 Runtime
- [Node.js 24](https://nodejs.org/) 与 npm
- Rust `nightly-2026-05-22` 与 `x86_64-pc-windows-msvc` 目标（`rust-toolchain.toml` 已固定）
- Visual Studio Build Tools（MSVC C++ 工具链与 Windows SDK）
- PowerShell（Windows PowerShell 5.1 或 PowerShell 7）

### 构建命令

```powershell
npm ci
.\fliex\build.ps1
```

`fliex/build.ps1` 会构建前端与自定义 Svelte 包，然后以 `--features custom-protocol,fliex-local --locked` 进行 Release
编译，生成 `aevora.exe`、`aevora-cli.exe`、`aevora-service.exe` 与 `aevora_hook.dll`。产物位于 `target/release/`，构建日志默认写入
`target/aevora-build.log`。

常用变体：

```powershell
# 复用现有 dist/，仅重新编译 Rust
.\fliex\build.ps1 -SkipUi

# 前端检查与测试
npm run type-check
npm test
npx oxlint

# Rust 检查与测试（使用 rust-toolchain.toml 指定工具链）
cargo check --locked
cargo test --locked
```

`src/static/widgets/aevora-*` 中的可选组件由 `fliex/desktop-widget-source/<name>/` 构建：

```powershell
node fliex/desktop-widget-source/notes/build.mjs
node fliex/desktop-widget-source/calendar/build.mjs
node fliex/desktop-widget-source/todo/build.mjs
node fliex/desktop-widget-source/performance/build.mjs
node fliex/desktop-widget-source/focus/build.mjs
```

首次构建需要联网（或已准备好的 npm / Cargo 缓存）下载依赖。仓库不依赖本机绝对路径；维护者构建/部署脚本说明见
[`fliex/README.md`](fliex/README.md)。

## 技术栈

- **后端：** Rust 1.97 nightly、Tauri 2、Tokio、Windows API/WinRT、`windows-rs`、`sysinfo`、仅监听 `127.0.0.1` 的 Salvo
  HTTP 服务
- **前端：** React/Preact、TypeScript、Svelte 5、esbuild 打包、antd 基础组件、`@preact/signals`
- **打包：** Cargo workspace、npm workspaces、Tauri NSIS 安装器与 NSIS hooks
- **资源：** 兼容 Seelen UI 的组件/主题/插件 YAML 与 `aevora-cli` CLI

## 数据、隐私与安全

- **数据目录：**
  `%APPDATA%\com.novafliex.aevora`（设置、主题、组件、壁纸与组件数据）、`%LOCALAPPDATA%\com.novafliex.aevora`（缓存、WebView2
  配置、`logs\Aevora.log`）、`%TEMP%\com.novafliex.aevora`。
- **可选路径覆盖：** `AEVORA_DATA_DIR`、`AEVORA_CACHE_DIR`、`AEVORA_TEMP_DIR`
  接受与默认值不同的绝对路径；不会自动移动已有配置。
- **Aevora 状态文件：** 应用数据目录下的
  `aevora-appearance.json`、`aevora-desktop-edit.json`、`aevora-wallpaper.json`、`aevora-layouts.json`。
- **本地构建行为：** `fliex-local` 构建不连接上游遥测、云同步、账号登录、Discord RPC、官方更新或官方资源商店下载；详见
  [`docs/architecture.md`](docs/architecture.md)。
- **安全报告：** 请按 [`SECURITY.md`](SECURITY.md) 私下报告，不要公开贴出凭据、个人路径或桌面截图。

## 文档

- [架构说明](docs/architecture.md)
- [品牌、许可与兼容标识](docs/aevora-brand.md)
- [性能测量与方法](docs/performance.md)
- [仓库审计报告与验证状态](docs/audit-report.md)
- [第三方声明](THIRD_PARTY_NOTICES.md) · [NOTICE](NOTICE) · [许可证](LICENSE)
- [开发者文档](documentation/)（资源、组件、主题、插件、设计系统）
- [上游 Seelen UI 变更日志](docs/upstream-changelog.md) · [Aevora 变更日志](CHANGELOG.md)

## 参与贡献

欢迎提交问题报告、文档修正与聚焦的 Pull Request。开始前请阅读 [`CONTRIBUTING.md`](CONTRIBUTING.md) 与
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。请勿在 issue
或提交中包含个人路径、私人桌面截图、凭据或用户配置目录。安全问题请通过 [`SECURITY.md`](SECURITY.md) 报告。

## 许可证与上游致谢

- **项目许可证：** [GNU Affero General Public License v3.0 or later](LICENSE)（AGPL-3.0-or-later）。
- **上游项目：** [Seelen UI](https://github.com/eythaann/Seelen-UI)，感谢 eythaann、上游贡献者以及所有被 Aevora
  借鉴的工作。
- **上游版权：** Copyright © 2024 eythaann and Seelen UI contributors。
- **Aevora 修改：** Copyright © 2026 Fliex。
- **第三方组件：** 见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)、[`NOTICE`](NOTICE) 与
  [`src/static/fliex/qrc2lrc-LICENSE`](src/static/fliex/qrc2lrc-LICENSE)。

Aevora 与 Seelen UI 原项目无从属关系，也不代表其官方发行版。分发 Aevora 二进制或安装包时，请遵守 AGPL-3.0-or-later
及随附第三方许可证。

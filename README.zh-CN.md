<p align="center">
  <img src="src/static/icons/app/icon.svg" width="96" alt="Aevora 标志" />
</p>

<h1 align="center">Aevora</h1>

<p align="center"><strong>重新定义你的桌面。</strong><br />
<a href="README.md">English</a> | 简体中文</p>

> Aevora 是由 [Fliex](https://github.com/novafliex) 发起并维护的独立衍生项目，基于 Seelen UI 2.8.13。
>
> Aevora 与 Seelen UI 原项目无从属关系，也未获得其官方背书。

Aevora 是一个 Windows 桌面外壳与个性化工作空间。它保留 Seelen UI
的组件、主题与插件资源体系，并加入重新设计的设置中心、可视化桌面编辑、可选桌面组件、玻璃透明度调节、Dock/媒体修复，以及关闭上游遥测、云同步、账号登录和官方自动更新的本地构建模式。

**许可证：** AGPL-3.0-or-later · **平台：** Windows 10/11 x64 · **下载：**
[GitHub Releases](https://github.com/novafliex/Aevora/releases)

![Aevora 设置中心 — 外观](docs/assets/settings-appearance.png)

## 功能概览

| 模块                | 实际能力                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **设置中心**        | 重新设计的设置外壳，包含桌面、组件、Dock、外观、交互、系统、插件管理与实验功能页面；自动保存；浅色 / 深色 / 跟随系统模式。                 |
| **外观与壁纸**      | 主题与强调色、Aevora 卡片玻璃透明度实时调节（40–100%）、原生 Windows 壁纸选择与填充模式、备份与恢复。                                      |
| **桌面布局编辑**    | 右键桌面打开 Aevora 菜单；可视化编辑模式支持拖动/缩放组件、8px 网格与边缘吸附、对齐参考线、撤销/重做、恢复默认、隐藏组件及持久化布局覆盖。 |
| **可选组件**        | 安装包内置便签、月历、待办清单、性能监视和专注计时；默认关闭，可在 **设置 → 组件** 启用。同名用户组件优先于内置组件加载。                  |
| **Dock 与桌面外壳** | 兼容 Seelen UI 的 Dock、工具栏、媒体与窗口管理资源；包含 Aevora 的 Dock 动态容量/溢出、自动隐藏恢复与桌面组件层级修复。                    |
| **本地独立运行**    | `fliex-local` 发布构建关闭上游遥测、云备份、账号登录、Discord RPC、官方更新检查与官方资源商店下载。                                        |
| **资源系统**        | 组件、主题、插件、图标包与壁纸沿用 Seelen UI 资源模型（`@username/resource`），兼容已有资源与配置。                                        |

### 可选桌面组件

| 组件         | 说明                                               |
| ------------ | -------------------------------------------------- |
| **便签**     | 桌面随手记录，自动保存到本地。                     |
| **月历**     | 可切换月份的月历视图，今日高亮。                   |
| **待办清单** | 轻量任务列表，支持添加、勾选完成与删除，自动保存。 |
| **性能监视** | 通过后端系统事件实时显示 CPU 与内存占用。          |
| **专注计时** | 25 分钟专注 / 5 分钟休息计时器，本地记录完成次数。 |

<p>
  <img src="docs/assets/widget-performance.png" width="300" alt="性能监视组件" />
  <img src="docs/assets/widget-focus.png" width="300" alt="专注计时组件" />
</p>

## 与 Seelen UI 的关系

Aevora 是**独立衍生项目**，不是 Seelen UI 官方发行版。项目保留上游 Git 历史、AGPL 许可证、版权声明和第三方署名。

- **上游基线：** Seelen UI 2.8.13（上游提交 `f3b80ed`）。
- **Aevora 新增 / 修改：**
  设置中心重构、玻璃透明度、原生桌面右键菜单与可视化编辑、壁纸备份/恢复、可选桌面组件、本地构建门控、Dock/媒体修复、文档与打包清理。
- **为兼容而保留：** 应用标识 `com.seelen.seelen-ui`、可执行文件
  `seelen-ui.exe`、`slu.exe`、`slu-service.exe`、`sluhk.dll`、`@seelen/*` 资源命名空间、`seelen-ui.uri`
  深链协议、启动任务 `\Seelen\Seelen UI Service`。

由于这些标识与上游共用，**不要在同一台电脑上同时安装或运行 Aevora 与 Seelen UI
或其他衍生版本**。安装、升级或卸载前请先备份配置。完整的标识、署名与迁移注意事项见
[`docs/aevora-brand.md`](docs/aevora-brand.md)。

## 安装与使用

1. 从 [GitHub Releases](https://github.com/novafliex/Aevora/releases) 下载 Windows x64 安装包，并对照版本说明校验
   SHA-256。
2. 以管理员权限运行安装程序。当前版本按机器安装到 `Fliex\Aevora`，并注册启动任务 `\Seelen\Seelen UI
   Service`。公开安装包目前未签名。
3. 启动后默认停留在原生 Windows 桌面并显示通知区域图标。右键托盘图标可切换到 **Aevora
   桌面**、打开 **设置** 或 **退出**；也可使用 `slu` 命令行（如 `slu settings`、`slu desktop aevora`）。
4. 打开 **设置 → 组件** 按需启用便签、月历、待办清单、性能监视或专注计时。右键桌面可打开 Aevora 菜单并进入“编辑桌面”。
5. 可在 Windows 设置 → 应用中卸载。如需保留组件、主题或布局覆盖，请先备份 `%APPDATA%\com.seelen.seelen-ui`。

**系统要求：** Windows 10/11 x64、Microsoft Edge WebView2 Runtime，以及创建按机器启动任务所需权限。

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
编译，生成 `seelen-ui.exe`、`slu.exe`、`slu-service.exe` 与 `sluhk.dll`。产物位于 `target/release/`，构建日志默认写入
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
- **资源：** 兼容 Seelen UI 的组件/主题/插件 YAML 与 `slu` CLI

## 数据、隐私与安全

- **数据目录：**
  `%APPDATA%\com.seelen.seelen-ui`（设置、主题、组件、壁纸与组件数据）、`%LOCALAPPDATA%\com.seelen.seelen-ui`（缓存、WebView2
  配置、`logs\Aevora.log`）、`%TEMP%\com.seelen.seelen-ui`。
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

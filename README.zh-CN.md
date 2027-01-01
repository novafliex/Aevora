<h1 align="center"><img src="src/static/icons/app/icon.svg" width="36" align="absmiddle" alt="" /> Aevora</h1>

<p align="center">把应用、文件和网页按项目放在一起，随时切回熟悉的 Windows 桌面。</p>

<p align="center">
  <a href="https://github.com/novafliex/Aevora/releases/tag/v1.0.2-aevora.1"><strong>下载 Aevora 1.0.2（Windows 预发布版）</strong></a>
  &nbsp; · &nbsp; <a href="changelog.md">更新记录</a>
  &nbsp; · &nbsp; <a href="README.md">English</a>
</p>

<p align="center">
  <img src="docs/assets/studio-dark.png" width="760" alt="Aevora 深色模式下的桌面空间、工作区和 Dock" />
</p>

<details>
<summary>查看浅色模式</summary>

<p align="center">
  <img src="docs/assets/studio-light.png" width="760" alt="Aevora 浅色模式下的桌面空间、工作区和 Dock" />
</p>

</details>

## 第一次使用

1. **安装。** 在发布页选择 Windows 10 / 11 x64 安装包。请先退出旧版 Aevora 和 Seelen UI，并确认已安装 Microsoft Edge WebView2 Runtime。预发布安装包未签名。
2. **切换桌面。** 从系统托盘的 Aevora 菜单进入 Aevora 桌面。想回到 Windows 时，在同一菜单切回即可。
3. **整理工作区。** 打开 **设置 → 组件**，进入工作区管理。给工作区起个名字，再把编辑器、项目文件夹和文档网址放在一起，下次开工就能直接找到。

## 按自己的习惯布置桌面

**先选屏幕，再排布局。** 在「桌面空间」切换显示器，查看对应的壁纸和组件位置。点「编辑桌面」拖动或缩放组件，靠近边缘时会自动吸附。点「预览运行效果」查看整体布局。

**从 Dock 找到要用的窗口。** 固定常用应用，从预览里选中要切换的窗口。听歌时可以在媒体区查看曲目、切换播放来源，或打开桌面歌词。

**让外观跟随系统。** 也可以在「外观」里固定使用浅色或深色。单独调整 Aevora 的强调色和卡片透明度，Windows 的系统配色保持不变。

<details>
<summary>便签、月历、待办、性能监视与专注计时</summary>

| 组件         | 说明                                               |
| ------------ | -------------------------------------------------- |
| **便签**     | 自动保存标题与正文，也可按 Ctrl+S 立即保存。 |
| **月历**     | 选择日期后可在下方记录一条日程。清空文字即可移除日期标记。 |
| **待办清单** | 回车添加，点击勾选，支持编辑和撤销本次打开后最近 20 次删除。 |
| **性能监视** | 按系统事件更新 CPU 和内存，分别提示数据是否可用。 |
| **专注计时** | 专注 25 分钟、休息 5 分钟。重启恢复进度，按完成日期统计当天次数。 |

数据保存在本地。如出现“保存失败”，可直接点击重试。读取失败时会保留原文件并暂停编辑，修复文件后可点击重新读取。

</details>

<details>
<summary>管理插件和布局</summary>

在 **设置 → 插件管理** 中按名称、说明或 ID 搜索。工具栏和 Dock 插件可以放在左侧、中间、右侧，选择“不显示”即可移除入口并保留插件。窗口管理器每次只选一个默认布局，各工作区和显示器的单独设置仍然优先。组件关闭时可以提前配置，重新启用后生效。

</details>

### 1.0.2 预发布版的播放控制

浏览器同时打开两个播放标签页时，可以手动选定其中一个。即使暂停播放或标签页顺序改变，控制仍跟着选中的会话。关闭它后，迟到的歌词不会覆盖下一首歌。播放器没有提供有效时长时，进度条会禁用拖动。

### 1.0.2 预发布版的安装器、桌面编辑与 Dock 修复

- **安全的原地覆盖升级与修复。** 升级或修复已有安装时，只原地替换经确认属于 Aevora 的文件。旧卸载器清除注册记录后遗留的 `static` 与 `uninstall.exe` 会被识别为 Aevora 残留，而不会再阻止安装器；暂存或服务注册失败会恢复之前的文件，中断的更新会在下次运行时恢复，未知目录、Seelen UI、用户配置、壁纸、Dock、组件与工作区均保持不变。
- **更可靠的桌面编辑与预览。** 打开桌面编辑时改为读取缓存的本地组件窗口句柄，不再等待 Tauri 主循环；覆盖层无法启动时会显示错误，而不是直接关闭设置窗口；启动各阶段耗时写入日志。桌面空间预览中的工作区会依据真实显示器尺寸与工作区配置计算图标、标题与间距比例，与桌面实际效果保持一致。
- **Dock 托盘窗口恢复。** 恢复隐藏窗口时会等待窗口真正可见并取消最小化，再确认前台激活成功；激活失败按失败处理并与原生解析结果核对，避免对 shell 类应用重复冷启动。相关路径已补充自动化回归测试；新安装包在真实桌面的 20 轮验收仍待完成。

## 本地数据与隐私

设置、工作区和组件数据保存在本机，卸载时保留用户配置。默认的 `fliex-local` 构建关闭了上游遥测、账号登录、云同步和自动更新。请从发布页手动获取更新。

<details>
<summary>数据目录与命令行</summary>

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

从托盘菜单或 `aevora://settings` 打开设置。也可以使用命令行。

```powershell
aevora-cli settings
aevora-cli desktop aevora
aevora-cli desktop windows
```

</details>

## 开发与贡献

<details>
<summary>从源码构建与测试</summary>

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

</details>

<details>
<summary>项目文档和贡献指南</summary>

- [架构说明](docs/architecture.md)
- [品牌、许可与兼容标识](docs/aevora-brand.md)
- [性能测量与方法](docs/performance.md)
- [仓库审计报告与验证状态](docs/audit-report.md)
- [第三方声明](THIRD_PARTY_NOTICES.md) · [NOTICE](NOTICE) · [许可证](LICENSE)
- [开发者文档](documentation/)（资源、组件、主题、插件、设计系统）
- [上游 Seelen UI 变更日志](docs/upstream-changelog.md) · [Aevora 变更日志](changelog.md)

## 参与贡献

欢迎提交问题报告、文档修正与聚焦的 Pull Request。开始前请阅读 [`CONTRIBUTING.md`](CONTRIBUTING.md) 与
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。请勿在 issue
或提交中包含个人路径、私人桌面截图、凭据或用户配置目录。安全问题请通过 [`SECURITY.md`](SECURITY.md) 报告。

</details>

## 许可证与上游致谢

Aevora 由 [Fliex](https://github.com/novafliex) 独立维护，基于 Seelen UI 2.8.13（`f3b80ed`）。

- **项目许可证：** [GNU Affero General Public License v3.0 or later](LICENSE)（AGPL-3.0-or-later）。
- **上游项目：** [Seelen UI](https://github.com/eythaann/Seelen-UI)，感谢 eythaann、上游贡献者以及所有被 Aevora
  借鉴的工作。
- **上游版权：** Copyright © 2024 eythaann and Seelen UI contributors。
- **Aevora 修改：** Copyright © 2026 Fliex。
- **第三方组件：** 见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)、[`NOTICE`](NOTICE) 与
  [`src/static/fliex/qrc2lrc-LICENSE`](src/static/fliex/qrc2lrc-LICENSE)。

Aevora 与 Seelen UI 原项目无从属关系，也不代表其官方发行版。分发 Aevora 二进制或安装包时，请遵守 AGPL-3.0-or-later
及随附第三方许可证。

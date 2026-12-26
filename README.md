<div align="center">

<img src="src/static/icons/app/icon.svg" width="96" alt="Aevora" />

# Aevora

**Redefine Your Desktop. / 重新定义你的桌面。**

[![License: AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue.svg)](LICENSE)

</div>

> Aevora is an independently maintained derivative of Seelen UI, developed and maintained by Fliex. It introduces redesigned interfaces, enhanced desktop interactions, developer workspaces, and AI-oriented productivity features.
>
> Aevora is not affiliated with or endorsed by the original Seelen UI project.

Aevora 是由 Fliex 发起并维护的独立衍生项目，基于 **Seelen UI 2.8.13** 扩展功能、优化交互与视觉，面向开发者与 AI 时代的 Windows 桌面工作空间。项目保留上游版本历史、许可证与版权声明。

---

## 上游来源与修改事实

- **上游项目**：[Seelen UI](https://github.com/eythaann/Seelen-UI)（https://github.com/eythaann/Seelen-UI）
- **上游基线**：Seelen UI `2.8.13`（上游提交 `f3b80ed`，`chore(release): finish v2.8.13`）
- **当前分支**：`aevora/brand`
- **许可证**：AGPL-3.0-or-later。根目录 [`LICENSE`](LICENSE) 为上游原始 AGPL-3.0 文本，未移除、未替换；上游作者版权归 eythaann 与 Seelen UI 贡献者所有，Aevora 修改部分 © 2026 Fliex。
- **修改事实**：
  - 2026-12-20 / 2026-12-21，由 **Fliex** 与 **OpenCode**（实现协助）持续修改。
  - 功能与实现类修改：性能优化、窗口捕获压力控制、响应式液态玻璃菜单、按需开始菜单与原生 WebView2 闲置内存策略、应用启动/激活与 Dock 生命周期修复、**Dock V2 动态容量/滚动箭头**等（见上游基线之后的提交历史与 [`docs/modified-files.md`](docs/modified-files.md)）。
  - 品牌与合规类修改：Aevora 用户可见品牌字符串、独立原创品牌图标/安装器素材、本地化文案、README 与许可证声明（提交 `0a00a44` 等）。
  - 本地独立运行改造：`fliex-local` 构建特性关闭官方遥测、云备份、账号会话、Discord RPC、官方更新/签名校验与资源商店下载；提供 `AEVORA_DATA_DIR` / `AEVORA_CACHE_DIR` / `AEVORA_TEMP_DIR` 路径覆盖（见下文“数据与配置隔离”）。
- **非原创声明**：Aevora 不把上游代码声称为 Fliex 独立原创。所有上游代码、素材与第三方依赖继续遵循其原有许可证与署名；详见 [`docs/aevora-brand.md`](docs/aevora-brand.md) 与 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
- **本地衍生版限制**：本衍生的 `fliex-local` 本地构建**不使用**官方代码签名、官方更新服务、官方资源商店、官方遥测、官方账号登录/云备份。它不会被官方更新覆盖，也不代表 Seelen UI 官方发行版。
- **下载**：Windows x64 安装包及对应版本说明见 [GitHub Releases](https://github.com/novafliex/Aevora/releases)。安装包需要管理员权限，目前未经过代码签名。请在安装前阅读版本说明中的兼容性和验证范围。

> 当前版本沿用 Seelen UI 的应用标识、用户数据目录及启动任务。若电脑已安装 Seelen UI 或其他基于它的版本，安装、升级和卸载可能影响现有版本，请先备份配置。首次安装后，便签、月历、待办、性能监视和专注计时可在设置中心的组件库按需启用。

---

## 功能概览

Aevora 继承 Seelen UI 的 Windows 桌面环境能力，并在本地衍生版中保留和增强以下体验：

- **Liquid Glass / Bento 视觉语言**：低饱和、克制精致的玻璃材质与 Bento 网格式布局，统一圆角、阴影与动效。
- **智能 Dock（含 Dock V2 动态容量）**：固定与临时应用统一管理；图标数量达到可配置上限（默认最大同时可见 10 个，支持 8/10/12/14 等选项）或触及 80% 屏宽上限时自动缩放并出现左右滚动箭头，保持居中、整图标吸附，音乐播放器独立完整可操作；支持鼠标滚轮/触控板横向滚动、完整图标吸附、多窗口合并与恢复、生命周期重建。
- **应用启动与激活**：按应用身份合并窗口与图标；支持启动新实例、激活已有窗口、恢复最小化/托盘隐藏窗口、多窗口应用切换与右键菜单（打开、新建窗口、固定/取消固定、关闭等）。
- **AI Workspace 与 Development**：面向开发者与 AI 工作流的桌面工作区与开发快捷入口。
- **QQ 音乐 / 滚动歌词 / 紧凑媒体**：系统媒体会话控制，优先识别 QQ 音乐；歌词使用 QQ 音乐本地缓存或用户导入 LRC，支持同步滚动歌词回退、歌曲信息/歌词模式互斥与持久化、紧凑媒体布局、独立媒体面板、右键隐藏/重新显示播放器。
- **时钟与状态栏**：桌面时钟、状态栏策略（仅桌面/智能/边缘/常显）、托盘图标与系统状态展示。
- **个性化**：主题、壁纸、图标包、插件与组件；保留现有桌面布局与用户配置。
- **按需开始菜单与原生闲置内存策略**：开始菜单懒加载、隐藏后释放；使用原生 WebView2 闲置内存策略，不靠删除功能或强制压力模拟换取低内存。
- **应用管理/性能模式**：性能模式（Disabled / Minimal / Extreme，对应高品质/智能均衡/极致节能）沿用既有枚举；窗口捕获压力控制与休眠策略优化。
- **本地化**：内置多语言翻译目录，主要品牌文案完成 Aevora 化；英文与简体中文提供专门的 Aevora 品牌介绍。

> 具体功能与设置以实际源码、设置界面和你的本地配置为准。部分历史性能/稳定性观测记录仅属于本机测试，不随开源包发布，也不构成对其他环境的性能承诺。

---

## 工作区布局

本机工作区位于 `D:\Software\Aevora`，按职责分离源码、工具链、工具、运行目录、发布目录与备份：

```text
D:\Software\Aevora\
├─ source\      完整 Git 仓库与上游历史（当前分支 aevora/brand）
├─ toolchain\   本地 Rust 工具链（rustup / cargo / nightly-2026-05-22 MSVC）
├─ tools\       品牌素材生成、补丁与只读许可证汇总脚本
├─ runtime\     本机部署运行目录（由 fliex/deploy.ps1 填充；当前审计时为空）
├─ release\     本地发布/安装包产物目录（当前审计时为空）
├─ backup\      迁移前备份、构建/检查日志、部署回滚备份
├─ docs\        品牌审计、迁移方案与工作区结构文档
└─ .git\        工作区元仓库（尚未提交；实际源码历史在 source\.git）
```

详细说明见工作区 [`docs/file-tree.md`](../docs/file-tree.md)。

> 说明：当前正在运行的桌面壳仍位于 `D:\Software\Seelen UI-FLIEX`，官方原版 `D:\Software\Seelen UI` 保持不动。将 `source` 构建部署到 `runtime` 或迁移应用标识前，请先阅读 [`docs/migration-plan.md`](../docs/migration-plan.md) 并取得用户明确确认。

---

## 构建

> 以下步骤面向本机 `D:\Software\Aevora` 工作区，与仓库内 `fliex/build.ps1`（当前版本）保持一致。构建不会修改全局环境变量、注册表、计划任务或用户配置。构建需要可用的网络或本机缓存来安装依赖与 Rust crate。

### 环境要求

- Windows 10/11 x64
- **Rust**：`rust-toolchain.toml` 固定为 `nightly-2026-05-22`（`rust-version = "1.97"`），目标 `x86_64-pc-windows-msvc`
- **MSVC 构建工具**：Visual Studio Build Tools（MSVC C++ 工具链）+ Windows SDK
- **Node.js 24**（本机验证版本 `v24.22.3`，npm `11.19.1`）
- 本地工具链已放在 `D:\Software\Aevora\toolchain\rust-toolchain`（含 `cargo\` 与 `rustup\`）。无需改动系统/用户级环境变量；脚本或当前 PowerShell 会话内临时设置即可：

```powershell
$env:RUSTUP_HOME = 'D:\Software\Aevora\toolchain\rust-toolchain\rustup'
$env:CARGO_HOME  = 'D:\Software\Aevora\toolchain\rust-toolchain\cargo'
$env:Path        = "$env:CARGO_HOME\bin;$env:Path"
```

仓库内 `.cargo/config.toml` 为 MSVC 目标配置了 `rust-lld` 链接器与静态 CRT；`src/Cargo.toml` 要求 Rust 1.97（nightly 2026-05-22）。

### 一键本地构建（推荐）

```powershell
Set-Location D:\Software\Aevora\source

# 仅首次或依赖变更时执行；会运行 postinstall（lefthook + build:lib）
npm ci

# 构建前端 + 自定义组件 + Rust Release 二进制（fliex-local）
.\fliex\build.ps1
```

`fliex\build.ps1` 当前执行以下动作（日志写入 `D:\Software\Aevora\backup\release.log`）：

1. 检查 `source\node_modules` 与 Node 可用；
2. `npm run build:ui -- --production` 构建完整前端到 `dist/`；
3. `node build-custom.mjs` 使用 esbuild 构建 `weg`、`media-popup`、`context-menu`、`fancy-toolbar` 四个自定义 Svelte 组件到 `dist-custom/`；
4. 将 `dist-custom/<name>/index.*` 覆盖进 `dist/svelte/<name>/`，并同步 `zh-CN`、`en` 组件翻译与设置页翻译目录；
5. 自动检测 `..\toolchain\rust-toolchain` 并设置 `RUSTUP_HOME` / `CARGO_HOME`（也兼容 PATH 中已有的 `cargo.exe`）；
6. 使用 Cargo Release（`--locked -j 2`，进程为 Idle 优先级以保持桌面流畅）编译 `seelen-ui` 包的全部二进制：`seelen-ui`、`slu`、`slu-service`，启用 `custom-protocol,fliex-local` 特性；并编译 `sluhk`（任务栏守卫 DLL）；
7. 检查 `target\release\` 下存在 `seelen-ui.exe`、`slu.exe`、`slu-service.exe`、`sluhk.dll`、`SHA256SUMS`、`SHA256SUMS.sig` 与 `static\`。

> `fliex-local` 是本地衍生构建的必需特性：关闭官方更新、签名校验、遥测、账号、云备份、Discord RPC 与资源商店下载。不要用不带 `fliex-local` 的官方默认构建对外分发，否则会使用上游官方更新源/签名校验。

### 手动命令（等价拆解）

```powershell
Set-Location D:\Software\Aevora\source
npm ci
npm run build:ui -- --production
node build-custom.mjs

# 将自定义组件与翻译同步到 dist（与 fliex/build.ps1 相同）
foreach ($name in 'weg','media-popup','context-menu','fancy-toolbar') {
  Copy-Item "dist-custom/$name/index.*" "dist/svelte/$name/" -Force
}

$env:RUSTUP_HOME = 'D:\Software\Aevora\toolchain\rust-toolchain\rustup'
$env:CARGO_HOME  = 'D:\Software\Aevora\toolchain\rust-toolchain\cargo'
$env:Path        = "$env:CARGO_HOME\bin;$env:Path"
$env:CARGO_PROFILE_RELEASE_LTO = 'false'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$env:CARGO_PROFILE_RELEASE_DEBUG = '0'

cargo build --release --locked -j 2 -p seelen-ui --bins --features custom-protocol,fliex-local
cargo build --release --locked -j 2 -p sluhk
```

说明：

- `fliex/upstream-dist.zip` 仅作为上游前端资源的历史归档保留；当前 `fliex/build.ps1` 会直接重新执行生产前端构建，不依赖该压缩包。
- `fliex/tauri.package.conf.json` 用于本地打包时关闭 `beforeBuildCommand` 与更新产物（`createUpdaterArtifacts: false`）；本地安装包尚未在本审计中生成或验证。
- 本地部署脚本为 `fliex\deploy.ps1`（需要管理员权限；会短暂停止任务 `\Seelen\Seelen UI Service`，将当前 `runtime\` 文件移入 `backup\deploy-backup-*` 并做失败回滚；同时把启动任务指向 `D:\Software\Aevora\runtime\slu-service.exe --startup`）。**在未确认并完成备份前不要运行部署脚本，也不要运行任何安装/卸载程序**；详见 [`docs/migration-plan.md`](../docs/migration-plan.md)。

---

## 测试与检查

在 `D:\Software\Aevora\source` 下执行（测试不要求真实桌面 GUI；不启动应用）：

```powershell
# 前端/核心库全部 Node 测试（src/ui/svelte/**/*.test.ts、libs/ui/**/*.test.ts 与 @seelen-ui/lib 测试）
npm test

# 应用管理测试（带后端桩加载器）
node --import ./src/ui/svelte/weg/appManagement/test-loader.mjs ./src/ui/svelte/weg/appManagement/appManagement.test.ts

# Dock 容量/生命周期与菜单几何测试（与上面相同，使用加载器执行）
node --import ./src/ui/svelte/weg/appManagement/test-loader.mjs ./src/ui/svelte/weg/appManagement/capacityLifecycle.test.ts
node --import ./src/ui/svelte/weg/appManagement/test-loader.mjs ./src/ui/svelte/weg/appManagement/menuGeometry.test.ts

# 类型与 Svelte 检查（tsc + svelte-check + @seelen-ui/lib type-check）
npm run type-check
# 或仅运行 svelte-check
.\node_modules\.bin\svelte-check.cmd --tsconfig .\tsconfig.json

# Rust 检查/测试（需要先设置上面的 RUSTUP_HOME / CARGO_HOME）
cargo check
cargo test
```

说明：

- 测试文件位于 `src/ui/svelte/**/*.test.ts`、`libs/ui/**/*.test.ts`、`libs/core/src/**/*.test.ts`（由 `npm test` 调用）；其中 `weg/appManagement` 下的测试依赖 `test-loader.mjs` 对 `@seelen-ui/lib` 做桩替换。
- `fliex/desktop-widgets` 与 `fliex/desktop-widget-source` 属于本机定制组件存档，不参与主项目 `npm test`；部署前请先备份用户配置。
- 构建日志与检查日志归档在 `D:\Software\Aevora\backup\`（如 `release.log`、`svelte-check.log`）。请以你实际运行得到的结果为准，不要仅凭历史日志宣称通过。

---

## 数据与配置隔离

当前本地衍生版采用**保守兼容策略**，默认继续使用上游应用标识与数据路径，避免破坏正在使用的配置、Dock 固定项、音乐偏好与开机任务：

- 应用标识仍为 `com.seelen.seelen-ui`；
- 配置/数据默认位于 `%APPDATA%\com.seelen.seelen-ui`，缓存/WebView2 用户数据默认位于 `%LOCALAPPDATA%\com.seelen.seelen-ui`（日志位于其 `logs\` 子目录，Aevora 构建下文件名为 `Aevora.log` 与 `Aevora Service.log`）；
- 临时目录默认位于系统临时目录下的 `com.seelen.seelen-ui`；
- 计划任务与启动服务仍沿用 `\Seelen\Seelen UI Service` 与 `slu-service.exe` 标识（部署脚本只更新任务指向的可执行路径，不改任务名/服务标识符）。

可选的**只读式路径重定向**（不移动、不删除旧目录；必须为绝对路径且不能与默认路径相同）：

| 环境变量 | 作用 | 默认值 |
| --- | --- | --- |
| `AEVORA_DATA_DIR` | 覆盖配置/主题/插件/组件/壁纸/声音包/剪贴板历史等数据目录 | `%APPDATA%\com.seelen.seelen-ui` |
| `AEVORA_CACHE_DIR` | 覆盖缓存目录（包含 `gen-icon-pack` 等；WebView2 用户数据目录的迁移需在独立迁移中一并评估） | `%LOCALAPPDATA%\com.seelen.seelen-ui` |
| `AEVORA_TEMP_DIR` | 覆盖临时文件目录 | `%TEMP%\com.seelen.seelen-ui` |

示例（仅示意，不会移动旧数据）：

```powershell
$env:AEVORA_DATA_DIR  = 'D:\Aevora\profile-test\data'
$env:AEVORA_CACHE_DIR = 'D:\Aevora\profile-test\cache'
$env:AEVORA_TEMP_DIR  = 'D:\Aevora\profile-test\temp'
```

> **待用户明确确认的高风险项**：将应用标识改为 Aevora 独立 ID、把 `%APPDATA%` / `%LOCALAPPDATA%` 数据复制到独立路径、重命名开机任务/服务/互斥量/注册表键/深链与文件关联、安装/卸载行为、签名证书与发布方式。方案、影响、校验与回滚步骤记录在工作区 [`docs/migration-plan.md`](../docs/migration-plan.md)，**尚未执行**。在没有确认前，请勿删除任何旧目录、旧任务或旧配置。

---

## 许可证与第三方声明

- **项目许可证**：GNU Affero General Public License v3.0 or later（AGPL-3.0-or-later）。完整文本见 [`LICENSE`](LICENSE)（上游原始文件，保留不变）。
- **上游署名**：Seelen UI © 2024 eythaann 与 Seelen UI 贡献者；上游项目：https://github.com/eythaann/Seelen-UI 。Aevora 修改部分 © 2026 Fliex。
- **第三方声明**：[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) 汇总上游 Seelen UI、`qrc2lrc.exe`（MIT，© 2026 jkbhuan，许可证文本见 `src/static/fliex/qrc2lrc-LICENSE`）、Tauri 2 / WebView2 / Rust crates、Node.js 构建依赖的许可证信息与统计口径。
- **品牌与素材规范**：[`docs/aevora-brand.md`](docs/aevora-brand.md)。
- **修改文件清单**：[`docs/modified-files.md`](docs/modified-files.md)。
- **品牌审计报告**：[`../docs/brand-audit.md`](../docs/brand-audit.md)。
- **迁移与回滚方案**：[`../docs/migration-plan.md`](../docs/migration-plan.md)。

### 不随开源/发布包分发的内容

以下内容仅属于 Fliex 本机或用户环境，**不属于 Aevora 开源分发内容，禁止对外上传或打包**：

- 个人壁纸、个人主题/图标包/组件配置、截图、日志与运行时配置；
- `backup/`（含 `backup/pre-aevora` 中的应用数据副本、报告、性能采样与截图）；
- 用户 `%APPDATA%` / `%LOCALAPPDATA%` 数据、凭据、令牌、会话与剪贴板历史；
- 上游开发自签名证书 `.cert/`（`Seelen.pfx`、`Seelen.pfx.pwd` 等）仅随上游仓库历史存在，**不得**用于 Aevora 签名，也不得进入发布包；
- `node_modules/`、`target/`、`dist/`、`dist-custom/` 等构建中间产物与依赖目录（安装包只打包运行所需文件，并按许可证要求附带声明）；
- `fliex/desktop-widgets`、`fliex/desktop-widget-source` 等本机定制组件存档，如未来公开需单独审核其原创性与许可证。

若未来对外分发二进制安装包，请按 AGPL-3.0-or-later 提供对应完整源码、构建脚本/材料、许可证与第三方声明，并先完成 [`docs/migration-plan.md`](../docs/migration-plan.md) 中需要用户确认的高风险项。本文档不构成法律意见。

# Aevora — Third-Party Notices / 第三方许可证声明

- 适用项目：**Aevora**（Seelen UI 2.8.13 的独立衍生项目，分支 `aevora/brand`）
- 声明日期：2026-12-21
- 项目许可证：**AGPL-3.0-or-later**（完整文本见 [`LICENSE`](LICENSE)）
- 维护者：Fliex

> 本文件是第三方组件与许可信息的汇总声明，**不构成法律意见**。完整许可证文本以各依赖包/仓库（`node_modules/*/LICENSE`、Cargo registry 中 crate 的 `Cargo.toml`/LICENSE、上游 `LICENSE`、`src/static/fliex/qrc2lrc-LICENSE`）为准。发表或对外分发二进制/安装包前，请随包附带本声明与完整的对应许可证文本，并履行 AGPL-3.0-or-later 的源码提供义务。

## 1. Aevora 项目与上游 Seelen UI

> Aevora is an independently maintained derivative of Seelen UI, developed and maintained by Fliex. It introduces redesigned interfaces, enhanced desktop interactions, developer workspaces, and AI-oriented productivity features.
>
> Aevora is not affiliated with or endorsed by the original Seelen UI project.

| 组件 | 版权/署名 | 许可证 | 说明 |
| --- | --- | --- | --- |
| Seelen UI 2.8.13（上游基线） | Copyright © 2024 eythaann and Seelen UI contributors；https://github.com/eythaann/Seelen-UI | **AGPL-3.0-or-later**（根 [`LICENSE`](LICENSE) 为上游原始 AGPL-3.0 文本，保留不变） | Aevora 全部上游代码与衍生修改基于该许可；修改部分 © 2026 Fliex（Fliex 与 OpenCode 于 2026-12-20/21 修改） |
| Aevora 工作区库 `@seelen-ui/lib`（`libs/core`） | 上游 Seelen UI 贡献者；Aevora 修改 © 2026 Fliex | `libs/core/package.json` 声明 **AGPL-3.0-only**（与根 `package.json` / `src/Cargo.toml` 的 AGPL-3.0-or-later 存在上游继承的声明差异，见 `docs/aevora-brand.md` 待办） | 库随项目源码以 AGPL 许可提供，属于项目自身组成部分 |
| Aevora 原创品牌素材 | Aevora 项目（Fliex），由 `tools/generate_brand_assets.py` 从零生成 | 随项目 AGPL-3.0-or-later | 不含上游 Seelen UI logo 图形；不包含任何字体文件（Segoe UI 仅在生成横幅位图时用于渲染） |

**版权与归属注意**：

- 根 `LICENSE` 不得移除或替换；上游作者署名与上游链接 https://github.com/eythaann/Seelen-UI 必须保留。
- Aevora 不把上游代码、上游素材或第三方作品声称为 Fliex 独立原创。
- 如对外分发 Aevora 二进制/安装包，必须同时提供/告知获取对应完整源码（含 `source/` 源码、构建脚本、锁定文件）的方式，并附带本声明与许可证文本。

## 2. qrc2lrc.exe（MIT）

| 组件 | 位置 | 版权 | 许可证 |
| --- | --- | --- | --- |
| `qrc2lrc.exe`（QQ 音乐 QRC → LRC 辅助工具） | `src/static/fliex/qrc2lrc.exe`（打包进 `static/fliex/`） | Copyright (c) 2026 **jkbhuan** | **MIT License**，完整文本保留在 [`src/static/fliex/qrc2lrc-LICENSE`](src/static/fliex/qrc2lrc-LICENSE) |

MIT 许可证要求：在软件的所有副本或重要部分中保留上述版权声明与本许可声明。分发安装包/运行目录时必须同时包含 `static/fliex/qrc2lrc-LICENSE`；不得删除或替换该文件。该程序为第三方独立工具，不由 Aevora/Fliex 所有。

## 3. 运行时与构建栈

| 组件 | 提供方/版本 | 许可证/性质 | 分发说明 |
| --- | --- | --- | --- |
| Tauri 2 应用框架 | tauri `2.12.0`、tauri-build `2.7.0`、tauri-plugin-dialog `2.8.0`、tauri-plugin-updater `2.13.0`（上游框架：https://github.com/tauri-apps/tauri） | Apache-2.0 OR MIT | 随 Rust 二进制静态链接；`tauri-plugin-updater` 仍作为依赖编译，但 `fliex-local` 下不检查/安装官方更新 |
| `tao`（窗口/事件循环，上游补丁） | `win-hotkeys`/`tao` 来自 https://github.com/eythaann/tao （branch `dev`，锁定提交 `99858075a2302263d8979a7b4ae39771b213d4ed`） | 见上游仓库及 crate 元数据（通常 Apache-2.0 OR MIT） | 通过 `Cargo.toml` 的 `[patch.crates-io]` 引入的上游 fork |
| `win-hotkeys` | https://github.com/Seelen-Inc/windows-keyboard-hook.git（锁定 `9123179fab1aa932a3eccc7c19848f3435989154`） | MIT（由上游 Seelen-Inc 维护） | 直接 git 依赖 |
| Microsoft Edge WebView2 Runtime | Microsoft | Microsoft 专有许可（不随 Aevora 仓库分发） | 系统/安装器安装或更新；`installer.nsi` 在系统缺少 WebView2 时按 Tauri 默认行为从 Microsoft 引导程序地址下载安装 |
| Windows API 绑定 | `windows` `0.62.2`、`windows-core`、`windows-collections`、`windows-future`、`webview2-com` `0.39.1` 等（windows-rs） | MIT OR Apache-2.0（`webview2-com` 为 MIT） | Rust 静态链接 |
| Rust 工具链 | `nightly-2026-05-22`（rustc/cargo，Rust 1.97）| MIT OR Apache-2.0 | 仅构建工具；不随 Aevora 产品二进制分发（工具链位于工作区 `toolchain/`，不进入发布包） |
| Node.js / npm 工具链 | 构建环境使用 Node.js 24（验证版本 `v24.22.3`）与 npm `11.19.1` | Node.js 为 MIT；npm 为 Artistic-2.0 | 仅构建工具，不随 Aevora 产品分发 |
| MSVC 构建工具 / Windows SDK | Microsoft | Microsoft 许可 | 仅构建工具 |
| NSIS（安装包脚本运行器） | 构建期由 Tauri bundler 使用 | 其自身许可证（zlib/libpng 类） | 仅构建工具 |

## 4. Rust Crates 依赖摘要（`Cargo.lock`）

### 4.1 统计口径

- 数据来源：`source/Cargo.lock`（`version = 4`）与本地工具链 `toolchain/rust-toolchain/cargo/registry/src/`、`cargo/git/checkouts/` 中各 crate 的 `Cargo.toml` 元数据；只读汇总脚本见工作区 `tools/license_summary.py`（不写入源码、不构建、不联网）。
- `Cargo.lock` 共 **796** 个 `[[package]]` 条目（**705** 个唯一 crate 名）：
  - registry 来源 **786** 个；
  - git 来源 **3** 个（2 个 git 仓库：`eythaann/tao` 与 `Seelen-Inc/windows-keyboard-hook`）；
  - 工作区成员 **7** 个（`seelen-ui`、`seelen-core`、`slu-ipc`、`slu-utils`、`slu-macros`、`positioning`、`sluhk`——项目自身，非第三方）。
- 本地元数据可解析 **600 / 796** 个条目的 `license` 字段；其余 **196** 个（多为 macOS/Linux/Android 等非 Windows 平台 crate、旧版本或当前本地 registry 缓存未展开的条目）未在本地缓存中找到 `Cargo.toml`，因此未计入下方统计。这不代表这些 crate 没有许可证；完整信息请以锁定版本 crate 源码内的 `Cargo.toml` 与 LICENSE 文件为准。
- 以下为**本地可解析的 600 个条目**的声明字段分布（保留原始 SPDX 表达式写法，未擅自归一化）：

| 数量 | 声明许可证（SPDX 表达式，原样） |
| ---: | --- |
| 279 | `MIT OR Apache-2.0` |
| 145 | `MIT` |
| 44 | `Apache-2.0 OR MIT` |
| 20 | `Apache-2.0` |
| 19 | `MIT/Apache-2.0` |
| 18 | `Unicode-3.0` |
| 12 | `Unlicense OR MIT` |
| 9 | `BSD-3-Clause` |
| 5 | `MPL-2.0` |
| 5 | `MIT OR Apache-2.0 OR Zlib` |
| 3 | `BSD-2-Clause` |
| 3 | `Apache-2.0 OR ISC OR MIT` |
| 2 | `Apache-2.0/MIT` |
| 2 | `Zlib OR Apache-2.0 OR MIT` |
| 2 | `0BSD` |
| 2 | `Zlib` |
| 2 | `MIT OR Zlib OR Apache-2.0` |
| 2 | `BSD-3-Clause OR Apache-2.0` |
| 2 | `BSD-3-Clause OR MIT OR Apache-2.0` |
| 2 | `ISC` |
| 2 | `Unlicense/MIT` |
| 2 | `BSD-2-Clause OR Apache-2.0 OR MIT` |
| 各 1 | `0BSD OR MIT OR Apache-2.0`、`ISC AND (Apache-2.0 OR ISC)`、`ISC AND (Apache-2.0 OR ISC) AND Apache-2.0 AND MIT AND BSD-3-Clause AND (Apache-2.0 OR ISC OR MIT) AND (Apache-2.0 OR ISC OR MIT-0)`、`BSD-3-Clause AND MIT`、`BSD-3-Clause/MIT`、`Apache-2.0 AND MIT`、`CC0-1.0 OR MIT-0 OR Apache-2.0`、`(Apache-2.0 OR MIT) AND BSD-3-Clause`、`Apache-2.0 / MIT`、`CC0-1.0 OR Apache-2.0`、`0BSD OR Apache-2.0`、`CC0-1.0`、`Apache-2.0 AND ISC`、`Apache-2.0 OR BSL-1.0`、`(MIT OR Apache-2.0) AND Unicode-3.0`、`CDLA-Permissive-2.0`、`BSL-1.0`、`BSD-3-Clause AND BSD-2-Clause` |

> 注：上表最后一行将多个仅出现 1 次的表达式合并展示；精确逐条结果可运行 `python tools\license_summary.py` 复现（只读）。

### 4.2 需要特别留意的非 MIT/Apache 类条款（本地可解析条目中）

| 类别 | 代表 crate（版本：声明） | 义务提示 |
| --- | --- | --- |
| MPL-2.0 | `cssparser`、`selectors`、`cssparser-macros`、`dtoa-short`、`option-ext` | 文件级 copyleft：分发修改后的 MPL 文件源码需可获取；未修改则保留声明与许可证文本 |
| Unicode-3.0 | `icu_*`、`litemap`、`zerovec`、`yoke`、`tinystr`、`writeable`、`unicode-ident` 等 | 保留 Unicode 版权与许可声明 |
| BSL-1.0 | `xxhash-rust` | Boost Software License 1.0，保留声明 |
| CDLA-Permissive-2.0 | `webpki-roots` | 数据许可，保留声明 |
| CC0-1.0 / Unlicense | `notify`、`aho-corasick`、`byteorder`、`walkdir`、`memchr` 等 | 宽松/公有领域式许可，仍建议保留声明 |
| Zlib / 0BSD / ISC / BSD 系 | `flate2`/`miniz_oxide`/`zlib-rs`、`adler2`、`ring`、`rustls`、`rustls-webpki`、`zstd`、`brotli`、`subtle`、`zerocopy` 等 | 保留版权与许可文本 |
| `Apache-2.0 OR BSL-1.0` | `ryu` | 选择 Apache-2.0 或 BSL-1.0 |
| `CDLA-Permissive-2.0` / `Unicode-3.0` 等双/多许可 | 见上表 | 按任一适用许可履行 |

在已解析的 600 个第三方 crate 中**未发现** GPL/LGPL/AGPL 类声明（MPL-2.0 为文件级 copyleft，已单列）。

### 4.3 直接 Rust 依赖（`src/Cargo.toml`）

`src/Cargo.toml` 声明的主要直接依赖及本地解析到的许可证：

- **Tauri/前端桥接**：`tauri`、`tauri-plugin-dialog`、`tauri-plugin-updater`（Apache-2.0 OR MIT）
- **序列化/基础工具**：`serde`、`serde_json`、`serde_yaml`、`parking_lot`、`log`、`uuid`、`widestring`、`itertools`、`clap`、`crossbeam-channel`、`rayon`、`regex`、`base64`、`arc-swap`、`notify-debouncer-full`、`backtrace`、`url`、`urlencoding`、`rand`、`rustfft`、`time`、`futures`（MIT OR Apache-2.0 或 Apache-2.0 OR MIT）；`os_info`、`phf`、`sysinfo`、`quick-xml`、`rusqlite`（bundled SQLite，SQLite 本身为公有领域）、`owo-colors`、`rust-i18n`、`urlencoding`、`fern`、`discord-rich-presence`、`tokio`（MIT）、`open`、`winreg`、`webview2-com`（MIT）、`win-hotkeys`（MIT）
- **图像/多媒体**：`image`、`webp`（MIT OR Apache-2.0）
- **网络/服务**：`reqwest`（MIT OR Apache-2.0）、`salvo`（Apache-2.0）
- **并发/系统**：`scc`（Apache-2.0）、`battery`（Apache-2.0 OR MIT）、`encoding_rs`（`(Apache-2.0 OR MIT) AND BSD-3-Clause`）、`walkdir`（`Unlicense/MIT`）
- **Windows**：`windows`、`windows-core`、`windows-collections`、`windows-future`、`win-screenshot`、`wmi`（MIT OR Apache-2.0）
- **工作区成员**：`slu-ipc`、`slu-utils`、`positioning`、`seelen-core`（项目自身，AGPL-3.0-or-later；见第 1 节关于 `libs/core` 声明差异）

> 以上仅列主要直接依赖；完整依赖树以 `Cargo.lock` 为准。未在本地解析到元数据的 196 个条目（尤其 Windows 构建实际使用的 crate）应在正式发布前通过 `cargo metadata`/`cargo deny` 或 crate 源码补齐许可证清单。

## 5. Node.js 依赖摘要（`node_modules` 与 `package-lock.json`）

### 5.1 统计口径

- 数据来源：`source/node_modules/*/package.json`（含 `@scope/*`，顶层已安装包 **423** 个，不含 `.bin` 等非包目录）与 `source/package.json` 直接依赖声明；只读汇总脚本 `tools/license_summary.py`。
- **`node_modules/` 不进入源码包/安装包/运行目录分发**；这些包仅用于构建、类型检查、测试与打包前端 bundle。但构建后的前端 JS/CSS bundle 中会包含部分运行时库代码，对外分发时仍需遵守相应许可证（见 5.4）。

### 5.2 已安装顶层包的声明许可证分布（423 个）

| 数量 | 声明 license 字段 |
| ---: | --- |
| 387 | MIT |
| 18 | ISC |
| 6 | Apache-2.0 |
| 3 | Apache-2.0 OR MIT |
| 2 | BSD-3-Clause |
| 2 | MPL-2.0 |
| 1 | AGPL-3.0-only（`@seelen-ui/lib`，工作区包 `libs/core`） |
| 1 | MIT OR Apache-2.0 |
| 1 | Python-2.0（`argparse`） |
| 1 | (MPL-2.0 OR Apache-2.0)（`dompurify`） |
| 1 | 0BSD（`tslib`） |

无缺失 `license` 字段的已安装包（423/423 均有声明）。`package-lock.json` 共 541 个包条目（含嵌套与多版本），其中 2 个条目未声明 license 字段，其余分布与上表一致并包含嵌套副本。

### 5.3 直接依赖（`package.json` dependencies + devDependencies）

| 许可证 | 数量 | 直接依赖 |
| --- | ---: | --- |
| MIT | 49 | `@commitlint/cli`、`@commitlint/config-conventional`、`@dnd-kit/{abstract,helpers,react,svelte}`、`@nyariv/sandboxjs`、`@preact/{compat,signals}`、`@types/*`、`antd`、`dprint`、`esbuild`、`esbuild-css-modules-plugin`、`esbuild-svelte`、`express`、`framer-motion`、`i18next`、`js-yaml`、`lefthook`、`lodash`、`moment`、`object-inspect`、`oxlint`、`preact`、`preact-render-to-string`、`qrcode`、`react-i18next`、`react-icons`、`react-router`、`rehype-stringify`、`remark-gfm`、`remark-parse`、`remark-rehype`、`svelte`、`svelte-check`、`svelte-preprocess`、`toml`、`tsx`、`unified`、`yargs`、`zod` |
| Apache-2.0 | 3 | `@seelen/translation-toolkit`、`flexsearch`、`typescript` |
| Apache-2.0 OR MIT | 2 | `@tauri-apps/api`、`@tauri-apps/cli` |
| (MPL-2.0 OR Apache-2.0) | 1 | `dompurify` |
| AGPL-3.0-only | 1 | `@seelen-ui/lib`（`file:./libs/core`，工作区自带包，不是外部第三方） |
| 别名依赖 | 1 | `real-react-dom` → `npm:react-dom@^19.0.0`（实际解析为 `react-dom@19.2.8`，MIT；另外安装的 `react@19.2.8`、`scheduler@0.27.0` 也为 MIT） |

已安装但不在上述直接依赖列表中的非 MIT/ISC 包（传递依赖）包括：`argparse`（Python-2.0）、`aria-query`/`axobject-query`/`detect-libc`（Apache-2.0）、`@tauri-apps/plugin-dialog`（MIT OR Apache-2.0）、`fast-uri`/`qs`（BSD-3-Clause）、`lightningcss` 与 `lightningcss-win32-x64-msvc`（MPL-2.0）、`tslib`（0BSD）等。

### 5.4 打包后前端 bundle 的第三方提示

运行时 UI 产物（`dist/`、`target/release/static/`）会打包以下类型的第三方代码（不限于）：

- Preact / React 兼容层、React Router、`@preact/signals`（MIT）
- Ant Design `antd`、`@ant-design/*` 相关（MIT）
- `@dnd-kit/*`（MIT）、`dompurify`（MPL-2.0 OR Apache-2.0——若选择 MPL 需注意文件级义务，或按 Apache-2.0 履行并保留声明）、`framer-motion`（MIT）、`i18next`/`react-i18next`（MIT）、`flexsearch`（Apache-2.0）、`qrcode`（MIT）、Svelte 运行时（MIT）
- 图标集 `react-icons`（MIT，内嵌各图标集的许可，如 Font Awesome CC BY 4.0 / MIT 等，需按具体图标集保留声明）
- 自定义组件构建中由 `esbuild`/`svelte-preprocess`/`postcss` 等处理的代码

> 建议在正式对外分发前使用构建产物许可扫描工具（如 `license-checker` / `rollup-plugin-license` 类工具）生成 bundle 级完整第三方声明与许可证全文，并随安装包一起提供。

## 6. 不属于开源/发布包的内容

以下内容仅存在于本机用户环境或备份中，**不是 Aevora 开源分发内容，禁止对外上传/打包**：

- 个人壁纸、主题、图标包、声音包、个人桌面组件（含 `fliex/desktop-widgets`、`fliex/desktop-widget-source` 存档）与个人配置；
- 用户 `%APPDATA%\com.seelen.seelen-ui`、`%LOCALAPPDATA%\com.seelen.seelen-ui` 下的设置、数据、WebView2 用户数据、日志、剪贴板历史、缓存；
- `backup/`（含 `backup/pre-aevora` 的 AppData 副本、报告、截图、性能 CSV、脚本）；
- `.cert/` 下上游开发自签名证书与口令文件（`Seelen.pfx`、`Seelen.pfx.pwd`、`Seelen.cer`）——不用于 Aevora 签名、不进入发布包；
- `node_modules/`、`target/`、`dist/`、`dist-custom/` 等构建依赖/中间产物（`node_modules` 不作为源码分发，但 UI bundle 中打包的第三方代码仍需按上述许可证声明）；
- 用户日志、凭据、令牌、会话与任何个人信息。

## 7. 获取完整许可证文本与更正

- 上游 Seelen UI：https://github.com/eythaann/Seelen-UI （根 `LICENSE` 已保留其 AGPL-3.0 文本）。
- `qrc2lrc.exe`：`src/static/fliex/qrc2lrc-LICENSE`。
- Rust crates：构建机 `toolchain/rust-toolchain/cargo/registry/src/` 中对应 crate 的 `Cargo.toml` 与 `LICENSE*`；或 crates.io / 上游 git 仓库对应锁定提交。
- Node.js 包：`node_modules/<pkg>/LICENSE*` 与 `package.json` 的 `license` 字段。
- 可复现只读汇总：在工作区根目录运行 `python tools\license_summary.py`（只读取包元数据与本地缓存，不写入、不联网、不构建）。

若发现遗漏或声明不准确，请在对外发布前更正本文件并补齐完整许可证文本；本文件随项目按 AGPL-3.0-or-later 提供。

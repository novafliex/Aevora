# Aevora 修改文件清单（Modified Files）

- 上游基线：Seelen UI `2.8.13`（`f3b80ed`，`chore(release): finish v2.8.13`）
- 分支：`aevora/brand`
- 审计时 HEAD：`d774cae`（2026-12-21）
- 任务交接时核心品牌/Dock 提交：`0a00a44`、`de3056f`、`6266322`；审计期间分支上又出现了 `b096c42`、`d774cae`（以及未提交的并行工作区改动）。**后续提交可能继续增加/调整文件**；完整逐文件差异请以 `git diff --name-only f3b80ed..HEAD` 与 `git status` 为准。
- 修改时间：2026-12-20 / 2026-12-21；修改者：Fliex（项目维护）与 OpenCode（实现协助）。

## 提交概览（上游基线之后）

| 提交 | 说明 |
| --- | --- |
| `84e285d`..`33424c3`（含 `cf6139d`、`592135a`、`eacadb1`、`16778a3`、`cde07e3`、`9e730c5`、`864dbf1`、`1a4776b`、`33424c3`） | 品牌化之前的 FLIEX 本地性能/交互修改：工具栏精简、媒体操作拆分、窗口捕获压力控制、空闲挂起、响应式玻璃菜单、按需开始菜单、原生 WebView2 闲置内存策略、桌面组件存档与品牌 opt-in 等 |
| `0a00a44` | Brand Aevora derivative, local-only services and independent UI assets（核心品牌、本地服务关闭、独立图标、翻译批量品牌化；342 个文件，其中 277 个 i18n 文件） |
| `de3056f` | Implement Dock V2 capacity, persistent width and window lifecycle reconciliation（Dock V2 动态容量、滚动箭头、生命周期重建） |
| `6266322` | Restore popup readiness and expose hidden music player recovery（右键弹窗就绪恢复、隐藏播放器重新显示） |
| `b096c42` | Add configurable Dock max-visible apps and polish capacity rail（Dock 最大同时可见应用数配置 8/10/12/14 等与箭头轨道优化；构建/部署脚本更新） |
| `d774cae` | Finish Aevora CLI art and workspace build/deploy scripts（CLI ASCII 标识、打包配置、删除首页已弃用的商店/新闻组件、部署脚本复制 LICENSE/THIRD_PARTY_NOTICES） |

> 截至 2026-12-21 审计时，工作区还存在未提交改动：`src/background/cli/uri/mod.rs`（`fliex-local` 禁止从官方服务下载资源）与未跟踪的 `dist-custom/`；本次文档写入新增/修改 `README.md`、`docs/aevora-brand.md`、`THIRD_PARTY_NOTICES.md`、`docs/modified-files.md`，均未提交。

---

## 1. 品牌元数据与打包

| 文件 | 修改内容 | 原因 |
| --- | --- | --- |
| `package.json` | `name: "aevora"`、Aevora 描述/关键词、`author.name: "Fliex"`、移除上游 repository 字段；许可证保留 `AGPL-3.0-or-later` | 包元数据品牌化，不改变内部依赖与脚本 |
| `src/Cargo.toml` | `description` 改为 Aevora Background（derivative）、`authors = ["eythaann", "Fliex"]`、`repository` 指向上游 https://github.com/eythaann/Seelen-UI.git、保留 `license = "AGPL-3.0-or-later"` | 保留上游署名与 AGPL；Cargo 包名仍 `seelen-ui`（内部标识） |
| `src/tauri.conf.json` | `productName: "Aevora"`、`publisher: "Fliex"`、版权声明包含上游 eythaann/Seelen UI 贡献者 + Aevora 修改 © 2026 Fliex、`shortDescription`/`longDescription`、`startMenuFolder: "Aevora"`、`.slu` 关联名/描述 `aevora.file` / `Aevora File`、移除 homepage | 窗口/安装器/展示名称品牌化；`identifier` 仍为 `com.seelen.seelen-ui`，深链仍 `seelen-ui.uri`，更新插件 `pubkey` 为空 |
| `src/templates/installer.nsi` | 头部注释、完成页链接改为上游 Seelen UI 署名 `https://github.com/eythaann/Seelen-UI`；沿用深色安装器主题与 `slu-service.exe` 启动 | 去除官方 Discord 引流，保留上游归属；安装/卸载目录与 `BUNDLEID` 逻辑暂未独立化（高风险，见迁移方案） |
| `src/templates/AppxManifest.xml` | `DisplayName`/`PublisherDisplayName`/`VisualGroup`/Application/CLI/Service 显示名与描述/`.slu` DisplayName 改为 Aevora、Fliex、`Aevora Terminal Tools`、`Aevora Service` | MSIX/Appx 展示品牌化；`Identity Name="Seelen.SeelenUI"`、旧 Publisher CN、`seelen-ui.file` 关联名等仍保留上游值待独立化 |
| `fliex/tauri.package.conf.json`（`d774cae` 新增） | `beforeBuildCommand: ""`、`createUpdaterArtifacts: false` | 本地打包覆盖上游配置，避免依赖已构建 UI 与更新产物 |
| `libs/slu-ipc/src/commands.rs` | CLI 名称 `Seelen UI` → `Aevora`、命令帮助文案 Aevora 化 | 用户可见 CLI 帮助；命令枚举/IPC 名不变 |
| `src/background/cli/mod.rs` | 主 CLI 名称 `Aevora`、`ensure Aevora is running` 错误提示 | 用户可见提示；错误文案中含上游历史信息的部分保留 |
| `src/slu/art.rs`（`d774cae`） | ASCII 标识内 `Seelen Corp` → `Aevora` | CLI 艺术字品牌化，保留图案本身 |
| `src/slu/resources.rs` | `This command needs Aevora to be running` | 用户可见错误提示 |
| `src/service/cli/mod.rs` | 作者 `Fliex and Seelen UI contributors`、about/long_about/after_help 改为 Aevora Service 并附上游链接 | 服务 CLI 归属与说明 |
| `src/background/server/http/scalar.html` | 标题/描述/标题源改 Aevora、favicon 改 `data:,`、外链仅保留上游 Seelen UI GitHub、移除了 seelen.io 网站/Discord 图标与链接 | 本地 HTTP API 文档页品牌化与去除官方站点引用；仍加载 jsDelivr Scalar 脚本 |

## 2. 本地化服务关闭、完整性与路径隔离（`fliex-local`）

| 文件 | 修改内容 | 原因 |
| --- | --- | --- |
| `src/background/telemetry.rs` | `start_telemetry()` 在 `fliex-local` 下提前返回 | 禁止向官方遥测端点上报；端点常量保留但休眠 |
| `src/background/backups/application.rs` | `on_settings_saved()`、`run_cloud_sync()` 在 `fliex-local` 下提前返回 | 禁止官方云备份上传/下载 |
| `src/background/backups/infrastructure.rs` | `start_backup_sync()` 在 `fliex-local` 下提前返回 | 不注册会话监听、不启动云同步 |
| `src/background/session/application/mod.rs` | `SessionManager::load()` 返回空会话；`login()` / `handle_auth_callback()` 返回“本地构建不使用官方账号服务”；`logout()` 仅清本地状态 | 禁止官方账号登录/回调/令牌刷新；保留命令签名兼容 |
| `src/background/utils/discord.rs` | `start_discord_rpc()` / `update_discord_rpc()` 在 `fliex-local` 下直接成功返回；状态文本/按钮改为 Aevora + 上游 Seelen UI 链接 | 禁止连接 Discord RPC；清理官方 Seelen 推广链接 |
| `src/background/utils/updater.rs` | `check_for_updates()` 在 `fliex-local`（及 dev/debug/fixed runtime/Appx）下返回 `None` | 禁止官方自动更新覆盖本地定制 |
| `src/background/exposed.rs` | `has_fixed_runtime()` 在 `fliex-local` 下恒为 true | UI 显示固定版本/本地构建更新说明，不提示官方更新 |
| `src/build.rs` | `fliex-local` 构建不签名，写入内嵌 `manifest` 与占位 `SHA256SUMS.sig` 文本 | 本地无官方签名私钥；运行时按内嵌清单校验静态资源 |
| `src/background/utils/integrity/checksums.rs` | `fliex-local` 跳过 minisign 签名校验，改为比较 `SHA256SUMS` 与内嵌 manifest，并继续校验 `static/` 文件 SHA-256 | 本地文件完整性校验，不使用官方签名；非本地构建保留原签名校验路径 |
| `src/background/utils/integrity/mod.rs` | 启动日志 `Starting Aevora v{version}` | 用户可见日志品牌化 |
| `src/background/logger.rs`、`src/service/logger.rs` | 日志文件名 `Aevora.log`/`Aevora.log.bak`、`Aevora Service.log`/`.bak`；`fliex-local` 日志级别降为 Info | 品牌化并降低日志开销；日志目录仍为 `%LOCALAPPDATA%\com.seelen.seelen-ui\logs` |
| `src/background/state/application/aevora_paths.rs`（新增） | 新增 `branded_label`、`data_override`、`cache_override`、`temp_override`：读取 `AEVORA_DATA_DIR`/`AEVORA_CACHE_DIR`/`AEVORA_TEMP_DIR`，仅接受与默认值不同的绝对路径；含单元测试 | 提供不移动旧数据的可选路径重定向 |
| `src/background/utils/constants.rs` | `SeelenCommon::new()` 将数据/缓存/临时目录接入 `aevora_paths` 覆盖 | 隔离 opt-in；默认仍为上游路径 |
| `src/background/cli/uri/mod.rs`（**未提交**） | `fliex-local` 下 `process_uri` 处理资源下载时返回错误，不请求 `product.seelen.io` | 禁止资源 URI 从官方服务下载；变更在审计时仍为工作区修改 |
| `src/background/main.rs`、`state/application/mod.rs`、`performance.rs`、`windows_api/event_window.rs`、`service/main.rs`、`service/modules/app_management/application/mod.rs`、`service/modules/lifecycle/application/windows.rs` | 启动/退出/性能模式/ watcher/服务/崩溃守护/窗口标题与日志中的 Seelen UI 品牌字符串改为 Aevora；服务显示名 `Aevora Service` | 用户可见日志、提示和窗口标题品牌化；内部窗口类名、任务名、互斥量等保持上游值 |

## 3. 前端设置 UI 与本地化

| 文件 | 修改内容 | 原因 |
| --- | --- | --- |
| `src/ui/react/settings/components/navigation/index.tsx` | 侧栏 `<h1>Aevora</h1>`、使用新 `logo.svg` | 设置页品牌展示 |
| `src/ui/react/settings/components/WelcomeModal/infra.tsx` | 移除 Microsoft Store 评价/星级/定时评价提示与 `ms-windows-store://review` 调用，改为 Aevora 欢迎文案 + 上游非官方声明；保留 `welcomeModal` 持久化结构向后兼容 | 去除官方商店评价引导，展示 Aevora 来源与声明 |
| `src/ui/react/settings/modules/Home/index.tsx`、`index.module.css` | 移除 `MiniStore`/`News` 渲染，首页改为本地 Aevora 品牌卡片（`SessionView`）并居中限宽 | 不再请求官方商店推荐/新闻接口 |
| `src/ui/react/settings/modules/extras/session/infra.tsx`、`infra.module.css` | 删除登录按钮、资料卡、Sky 升级链接与 `SeelenLogin`/`SeelenLogout` 调用，改为 `aevora.tagline/about/upstream_notice/local_build` 品牌卡片 | 本地构建无官方账号/云服务，避免无效登录与官方推广 |
| `src/ui/react/settings/modules/extras/infrastructure.tsx` | 信息页分组标签 `Seelen UI` → `Aevora` | 关于/信息页品牌化 |
| `src/ui/react/settings/public/index.html` | 启动画面 logo 改为引用新 `./logo.svg`，背景色 `#151923` | 使用 Aevora 原创标志与配色 |
| `src/ui/react/settings/public/logo.svg`、`company_logo.svg` | 替换为 Aevora 原创标志（与 `icon.svg` 同一 SVG） | 去除上游 Seelen logo |
| `src/ui/react/settings/state/resources.ts` | 移除资源更新检查与 `resourcesWithUpdate` 轮询，固定为空数组 | 不再访问官方资源更新接口 |
| `src/ui/react/settings/modules/resources/ResourceCard.tsx`、`UpdatesModal.tsx`、`infra.tsx`、`IconPacks.tsx`、`Plugins.tsx`、`Theme/AllView.tsx`、`Wallpapers/AllView.tsx`、`Widget/AllView.tsx` | 移除更新检测、商店 `discoverUrl` 链接、更新弹窗渲染与商店链接按钮 | 去除官方资源商店发现/更新入口 |
| `src/ui/react/settings/modules/Home/MiniStore.tsx`、`MiniStore.module.css`、`News.tsx`、`News.module.css`（`d774cae` 删除） | 删除已无引用的官方产品推荐与新闻组件（原请求 `product.seelen.io/resources/featured`、`/blogs`、`seelen.io`、`discord.seelen.io`） | 清理死代码与残留官方网络请求 |
| `src/ui/react/settings/i18n/translations/en.yml`、`zh-CN.yml` | 欢迎/关于/版本固定/社区横幅文案改为 Aevora 衍生/非官方/本地构建说明，新增 `aevora:` 段落（slogan、about、upstream_notice、local_build） | 英文与简体中文关键品牌文案人工维护 |
| `src/background/i18n/*.yml`、`src/ui/react/settings/i18n/translations/*.yml`、`src/ui/svelte/{apps-menu,user-menu,weg,media-popup,context-menu,fancy-toolbar,...}/i18n/translations/*.yml`、`src/static/themes/default/i18n/description.yml`、`src/static/widgets/settings/i18n/*.yml` | 批量将用户可见品牌词 `Seelen UI`/`Seelen-UI`/`Seelen`/`Seelen Corp.` 替换为 Aevora/Fliex（不改 YAML 键与技术标识）；背景 i18n 的安全警报/服务未运行/权限说明 Aevora 化，移除“从官网重新安装”等表述 | 翻译目录品牌统一；由 `tools/rebrand_translations.py` 确定性替换，非完整翻译，部分语种仍需人工校对 |

## 4. 品牌素材（原创替换）

| 文件 | 修改内容 | 原因 |
| --- | --- | --- |
| `src/static/icons/app/icon.svg`、`icon.ico`、`16x16.png`、`24x24.png`、`32x32.png`、`48x48.png`、`64x64.png`、`128x128.png`、`128x128@2x.png`、`256x256.png`、`512x512.png` | 替换为 `tools/generate_brand_assets.py` 从零生成的 Aevora 标记（深色圆角玻璃砖 + 几何 “A”），重新导出 ICO/各尺寸 PNG | 替换上游 Seelen UI 图标，确保可合法公开分发的独立品牌素材 |
| `src/static/icons/setup/installer.svg`、`uninstaller.svg`、`installer.ico`、`uninstaller.ico`、`banner.png`、`banner.bmp` | 安装器/卸载器图标改为 Aevora 标记（卸载器带减号徽标）；横幅改为 164×314 深色 Bento 风格 + Aevora 标记 + `AEVORA` / `Redefine Your Desktop.` 字标（渲染时使用系统 Segoe UI，未分发字体文件） | 安装器/卸载器品牌化与独立授权 |

## 5. 静态配置

| 文件 | 修改内容 | 原因 |
| --- | --- | --- |
| `src/static/apps_templates/core.yml` | 管理模板项名称 `Seelen` → `Aevora`（`identifier.id` 仍 `seelen-ui.exe`） | 设置中应用模板展示名品牌化，保持可执行文件匹配兼容 |

## 6. Dock V2、菜单与自定义组件（功能/交互修改）

| 提交 | 文件 | 修改内容 | 原因 |
| --- | --- | --- | --- |
| `de3056f` | `src/background/widgets/weg/cli.rs`、`src/ui/svelte/weg/appManagement/appIdentity.ts`、`capacity.ts`（新增）、`capacityLifecycle.test.ts`（新增）、`lifecycle.ts`（新增）、`components/Dock.svelte`、`components/DockCapacity.svelte`（新增）、`components/items/UserApplicationItem.svelte`、`dockMenu.ts`、`i18n/translations/{en,zh-CN}.yml`、`state/capacity.svelte.ts`（新增）、`state/items.svelte.ts`、`state/system.svelte.ts`、`styles/global.css` | Dock V2 动态容量计算、80% 屏宽上限、图标缩放与整槽溢出、左右滚动箭头、持久化宽度、窗口/应用生命周期重建与边界测试 | 用户需求的 Dock 动态容量/滚动箭头与多应用稳定交互 |
| `6266322` | `src/ui/svelte/context-menu/{app.svelte,index.ts,state.svelte.ts}`、`src/ui/svelte/weg/dockMenu.ts` | 恢复右键弹窗就绪状态、暴露隐藏音乐播放器重新显示入口 | 修复 Dock 右键菜单/弹窗就绪与媒体播放器可恢复问题 |
| `b096c42` | `fliex/build.ps1`、`fliex/deploy.ps1`、`src/ui/svelte/context-menu/MenuItem.svelte`、`src/ui/svelte/weg/appManagement/{capacity.ts,capacityLifecycle.test.ts,menuGeometry.ts,menuGeometry.test.ts}`、`components/{Dock.svelte,DockCapacity.svelte}`、`dockMenu.ts`、`i18n/translations/{en,zh-CN}.yml`、`state/capacity.svelte.ts` | 可配置 Dock 最大同时可见应用数（如 8/10/12/14，默认 10）、容量轨道/箭头打磨、菜单几何与测试增强；构建/部署脚本改为工作区 `source/`、`toolchain/`、`runtime/`、`backup/` 布局 | 用户追加的“达到上限提前出现箭头”需求与工作区可移植构建部署 |
| 更早 FLIEX 提交（`84e285d`..`33424c3`） | 见 `git log --stat`、`fliex/README.md`、`backup/pre-aevora/reports/` | 性能优化、窗口捕获压力控制、媒体操作拆分、按需开始菜单、原生 WebView2 闲置内存策略、响应式玻璃菜单、桌面组件等 | 本地性能/交互增强；属于 Aevora 相对上游的修改，但非本次品牌提交 |

## 7. 本地定制组件与脚本（不随开源包分发）

| 文件/目录 | 说明 |
| --- | --- |
| `fliex/build.ps1`、`fliex/deploy.ps1`、`fliex/tauri.package.conf.json` | 工作区本地构建/部署/打包覆盖脚本（部署脚本会改任务 Action 路径，需管理员与用户确认） |
| `fliex/README.md`、`fliex/LOCAL-ARCHIVE.md`、`fliex/sample.ps1`、`fliex/upstream-dist.sha256`、`fliex/upstream-dist.zip` | 本机构建说明、采样脚本与上游前端构建归档（`upstream-dist.zip` 为上游 AGPL 内容归档，当前构建脚本不再依赖） |
| `fliex/desktop-widgets/`、`fliex/desktop-widget-source/` | 本机定制桌面组件部署文件与源码存档，仅本机使用；公开前需单独审核原创性与许可证 |

## 8. 本次新增/修改的文档（未提交）

| 文件 | 说明 |
| --- | --- |
| `README.md` | 替换上游 README 为 Aevora 中英双语 README |
| `docs/aevora-brand.md` | 扩展为正式品牌与许可规范 |
| `THIRD_PARTY_NOTICES.md`（新增） | 第三方许可证与依赖声明汇总 |
| `docs/modified-files.md`（新增） | 本文件 |
| 工作区 `../docs/brand-audit.md`、`../docs/migration-plan.md`、`../docs/file-tree.md` | 审计报告、迁移与回滚方案、工作区结构说明（位于 `D:\Software\Aevora\docs\`，不在源码仓库内） |
| 工作区 `../tools/license_summary.py`（新增） | 只读许可证汇总脚本 |

## 9. 未修改/保留的上游文件与内容

- 根 `LICENSE`、上游版权声明、上游 git 历史与大多数上游源码保持原样；上游 `.cert/` 开发证书、`.github/workflows/*`、`CLA.md`、`CONTRIBUTING`、`SECURITY.md`、`scripts/SubmitToStore.ps1`、`scripts/bundle.msix.ts`、`scripts/versionish.ts`、`libs/core/package.json`（`AGPL-3.0-only`）等仍保留上游内容，公开前需按 `docs/aevora-brand.md` 与 `../docs/brand-audit.md` 处理。

# FLIEX 本地性能版

Aevora 本地性能版基于 Seelen UI 2.8.13 独立衍生，保留上游 LICENSE 与版权声明。源码、构建材料、运行时和备份统一位于 `D:\Software\Aevora`。本地构建产物仅供本机验证，未经用户确认不要部署；不要公开上传配置、日志、截图、个人壁纸、凭据或上游 `.cert` 开发证书。

## 构建与部署

在 `D:\Software\Aevora\source` 执行 `./fliex/build.ps1`：默认以 Idle 最低优先级构建前端与 `seelen-ui`、`slu`、`slu-service`、`sluhk`，启用 `custom-protocol,fliex-local`，日志写入 `D:\Software\Aevora\backup\release.log`；已有最新 `dist` 时可用 `-SkipUi` 仅重编译 Rust。工具链位于工作区 `toolchain/rust-toolchain`，不修改全局环境变量。产物在 `source/target/release/`；不具备官方签名，不接收官方更新。

`./fliex/deploy.ps1` 需要管理员权限，仅在用户确认后执行：会备份现有任务 XML 与运行文件到 `D:\Software\Aevora\backup\deploy-backup-*`，将运行文件部署到 `D:\Software\Aevora\runtime` 并把任务 `\Seelen\Seelen UI Service` 的 Action 指向该目录的 `slu-service.exe --startup`（暂不改变应用标识/数据目录），失败时自动回滚。最终打包使用 `fliex/tauri.package.conf.json` 关闭更新产物；验收与只读检查脚本见 `D:\Software\Aevora\tools\acceptance` 与 `docs/aevora-acceptance-plan.md`。

## 操作

右键状态栏图标，在状态栏显示子菜单切换仅桌面、智能、边缘和常显。仅常显预留工作区。右键音乐区域选择五项菜单中的播放器设置。点击封面唤起当前播放器，点击文字切换歌词。歌词使用原有 QQ 音乐本地缓存或用户导入的 LRC。无同步歌词时回退。音乐偏好和状态栏策略使用 WebView 本地存储，清除 WebView 用户数据会重置这些偏好。

## 资源管理

使用系统媒体会话和原有窗口通知。进度插值仅在可见且播放时运行，Dock 按下一句歌词时间提前刷新。WTS 会话和电源广播控制休眠。文件夹变更通过 Windows 事件过滤并防抖，避免递归建立文件 ID 缓存。主配置、快捷键、规则、工具栏和 Dock 按文件原子替换，并对变更前的有效文件保留 last-good 副本。各文件独立保存，不保证跨文件事务。性能模式沿用原枚举 Disabled、Minimal、Extreme，分别对应高品质、智能均衡、极致节能。

## 回归

运行 node --import ./src/ui/svelte/weg/appManagement/test-loader.mjs ./src/ui/svelte/weg/appManagement/appManagement.test.ts 和 node_modules/.bin/svelte-check.cmd。运行 sample.ps1 long 1800 15 记录至少半小时，使用新文件名避免追加历史结果。进程树包含服务及 WebView2。I/O 是进程总传输量，GPU 是整数引擎计数器采样，不等于物理磁盘吞吐或精确的 GPU 平均值。

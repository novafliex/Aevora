# FLIEX 本地性能版

本地定制版基于 Seelen UI 2.8.13，保留上游 LICENSE。仅供本机部署。不要公开上传本地配置、日志、截图或凭据。

## 构建

使用本机原有的 work/rust-toolchain、node_modules、上游 dist 和固定运行目录。先确认上游已生成 dist，执行 ./fliex/build.ps1，再核对 ../release.log 的 Finished。脚本使用 Cargo release、custom-protocol 和 fliex-local，将资源清单嵌入本地程序并对静态文件做校验。它没有官方签名，不接收覆盖本地定制的自动更新。原版安装不受影响。辅助服务、CLI 和 DLL 沿用本机原版。需要更新时先建立新恢复点。

执行 ./fliex/deploy.ps1 会暂时重启桌面服务，在 D:/Software/Seelen UI-FLIEX 下保留上一版 deploy-backup。核实任务和进程路径、启动日志、实拍后再归档。

## 操作

右键状态栏图标，在状态栏显示子菜单切换仅桌面、智能、边缘和常显。仅常显预留工作区。右键音乐区域选择五项菜单中的播放器设置。点击封面唤起当前播放器，点击文字切换歌词。歌词使用原有 QQ 音乐本地缓存或用户导入的 LRC。无同步歌词时回退。音乐偏好和状态栏策略使用 WebView 本地存储，清除 WebView 用户数据会重置这些偏好。

## 资源管理

使用系统媒体会话和原有窗口通知。进度插值仅在可见且播放时运行，Dock 按下一句歌词时间提前刷新。WTS 会话和电源广播控制休眠。文件夹变更通过 Windows 事件过滤并防抖，避免递归建立文件 ID 缓存。主配置、快捷键、规则、工具栏和 Dock 按文件原子替换，并对变更前的有效文件保留 last-good 副本。各文件独立保存，不保证跨文件事务。性能模式沿用原枚举 Disabled、Minimal、Extreme，分别对应高品质、智能均衡、极致节能。

## 回归

运行 node --import ./src/ui/svelte/weg/appManagement/test-loader.mjs ./src/ui/svelte/weg/appManagement/appManagement.test.ts 和 node_modules/.bin/svelte-check.cmd。运行 sample.ps1 long 1800 15 记录至少半小时，使用新文件名避免追加历史结果。进程树包含服务及 WebView2。I/O 是进程总传输量，GPU 是整数引擎计数器采样，不等于物理磁盘吞吐或精确的 GPU 平均值。

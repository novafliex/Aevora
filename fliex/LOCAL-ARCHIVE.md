# 本地重建说明

此目录保留完整 Git 历史。fliex/desktop-widgets 是桌面组件实际部署文件，desktop-widget-source 是原始定制脚本。请根据需要恢复至本机 Seelen 配置目录中的 widgets，先备份现有配置。它们只供本机使用。

新环境先安装项目锁定的 Rust nightly 与 MSVC 构建工具，并使 cargo 可访问。执行 npm ci，随后 fliex/build.ps1。upstream-dist.zip 保存当前完整上游前端资源，脚本在缺少 dist 时展开它。已安装辅助原生程序仍从固定运行目录复用。

使用 fliex/deploy.ps1 部署会重启 Seelen 服务。更新前保留上一版以及用户配置。源码与产物仅用于本机定制，保持 AGPL-3.0-or-later 许可证。

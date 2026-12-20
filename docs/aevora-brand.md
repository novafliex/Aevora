# Aevora 品牌规范与许可

Aevora is an independently maintained derivative of Seelen UI, developed and maintained by Fliex. It introduces redesigned interfaces, enhanced desktop interactions, developer workspaces, and AI-oriented productivity features.

Aevora is not affiliated with or endorsed by the original Seelen UI project.

原项目：https://github.com/eythaann/Seelen-UI 。上游编辑及其全部作者保留原有署名。Aevora 继承上游的许可证，不把上游代码声称为 Fliex 独立原创。保留根目录 `LICENSE` 和第三方依赖的许可证；发布安装包时一并提供对应完整源码、构建材料与依赖清单。

## 品牌用词与内部标识

产品展示名称、安装包、窗口标题、应用清单市场展示由 Aevora 管理。Rust 包名、IPC 命令、Windows 服务名、任务名称、内部组件 ID、单独受许可约束的第三方素材继续使用上游名称/许可。官方 Seelen 安装、官方更新源和签名不适用于本独立版本。

用户数据、缓存、运行目录、标识及启动任务先在备份和可回滚方案下验收。没有用户明确确认，不移动配置或删除旧目录。将来发布的独立安装不应与原版同时注册同一服务/任务，也不应复用原版签名证书。

## 本次修改

- 2026-12-20/21：Fliex 本地性能/菜单改动（见各文件 diff 与 `fliex/README.md`）。
- 2026-12-21：菜单/本地化及打包中的品牌整理（见变更记录）。不改原有上游版权与许可证条款。

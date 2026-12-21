# V3 原生运行时源码补充审查

日期 2026-12-21。针对现有 docs/opensource-architecture-research-v3.md 中仍需细读的 Wisp、Vitrine 与 PixelPerch 源码。以下为现存本地浅克隆的固定提交分析。未构建、运行或执行其安装脚本，未复制其代码；不能据此断言实际内存或 FPS。

## Wisp

- 地址 https://github.com/SumirSeth/wisp ，提交 89fc01e8c95e6a0b2ccc99caa82a1e4371a04640（2026-12-20）；Cargo 0.11.1，Rust 2024，windows 0.62，许可证实读为 MIT，版权 Sumir Seth。
- 定位为 Windows 原生 Dock 与 Launcher。Cargo.toml 的直接依赖包含 Windows API、nucleo-matcher、serde/toml 等，没有直接 WebView/Tauri 依赖。不能据此推断实际运行的全部进程数量。
- [src/render.rs](https://github.com/SumirSeth/wisp/blob/89fc01e8c95e6a0b2ccc99caa82a1e4371a04640/src/render.rs#L530)：单线程 D2D 工厂、共享 DirectWrite 工厂；385–401 行按文本与宽度复用 text layout；1897–1935 行按键缓存位图，达到 2048 后清理。可借鉴缓存键、设备生命周期与尺寸变化后重建，Aevora 宜使用有字节/容量预算的 LRU，避免整批缓存清理造成突发。
- [src/app.rs](https://github.com/SumirSeth/wisp/blob/89fc01e8c95e6a0b2ccc99caa82a1e4371a04640/src/app.rs#L477)：Win32 消息循环，4308–4632 行仍有多个 timer 分支和 DPI/显示变更处理。并非全事件驱动。taskbar/worker.rs 74–116 行按需创建独立 worker；应用不能假定一线程实现。
- [src/dock/dodge.rs](https://github.com/SumirSeth/wisp/blob/89fc01e8c95e6a0b2ccc99caa82a1e4371a04640/src/dock/dodge.rs#L42)：进程外 WinEventHook 与窗口枚举用于智能避让。src/app/preview/host.rs 489 行为 DWM thumbnail 注册，引用了注销 API。Aevora 已有自己的系统事件与 DWM 预览，应复用而非重注册 hook。
- 预计集成成本高：Dock 全部窗口语义、托盘恢复、QQ 音乐及歌词、可访问性、用户配置均需保留。适合评估独立原生渲染器与图标缓存，不建议引入另一个 Dock 或复制其任务栏接管层。任务栏守卫及跨 Explorer 重启风险需实测。

## Vitrine

- 地址 https://github.com/vitrine-org/vitrine ，提交 58d8b6e54033d32577beeeebf2c59ada5a6dff4c（2026-11-05）。本地 Cargo metadata 仓库字段仍为 frascella-dev/vitrine，记录重定向/元数据差异。workspace 2.0.4、Rust 2024、MIT，版权 Emanuele Frascella。
- 定位原生桌面 widget 引擎。crates/vitrine-app/Cargo.toml 引用 Slint 设置界面及 windows-rs 0.62.2；vitrine-desktop 封装原生窗口、DirectComposition、监视器与输入；vitrine-render 管理场景和布局。独立 vitrine-script crate 依赖 rquickjs 0.14，并非纯无脚本引擎。
- [crates/vitrine-widgets/src/layout.rs](https://github.com/vitrine-org/vitrine/blob/58d8b6e54033d32577beeeebf2c59ada5a6dff4c/crates/vitrine-widgets/src/layout.rs#L22)：实例含 ID、包/组件、monitor、x/y/w/h、settings；Layout 有版本、网格和实例集合；68–85 行读取默认布局及原子保存；95 行附近对监视器/实例进行碰撞检查。与 Aevora DIY 需求高度吻合，建议设计独立兼容版本模型且默认 Classic 保留，不能沿用其默认空布局覆盖老用户。
- crates/vitrine-render/src/widget.rs 35、106 行包含 WidgetRenderer 与布局更新。crates/vitrine-desktop/src/input.rs 91、145、160 行有 suspended 状态与 Win32 输入消息循环。crates/vitrine-system/src/sampler.rs 使用同步系统 API、RAII Handle 和进程枚举；不应为每个 Aevora 组件重复生成采集线程/扫描。
- crates/vitrine-script/src/lib.rs 78、120 行有 bundle 执行预算和每组件脚本状态。Aevora 官方组件当前由编译时注册的 Rust/Svelte 模块提供，不需要将 QuickJS 作为默认常驻依赖。动态脚本/市场涉及新的安全、资源与维护负担，暂不引入。
- 预计集成成本中高：借鉴布局模型和事件生命周期可先独立纯模型测试；原生窗口/脚本体系完整移植成本高。Vitrine 的第三方依赖、脚本边界和实际内存未在此实验中验证。

## PixelPerch

- 地址 https://github.com/Rover1218/PixelPerch ，提交 9163a7a7bdf76f8e5ee34ef0b7afb48ba615df3d（2026-12-19），Cargo 1.3.0，Rust 2024，windows crate 0.101。许可证 MIT、版权 Rover1218。
- 定位 Windows 11 动态岛与 Dock，涉及网络、媒体、系统监控、剪贴板、壁纸及组件。Cargo.toml 可证涉及 Direct3D11、DXGI、Direct2D、DirectWrite、Windows Composition、GSMTC 等 API，不直接依赖浏览器运行时。
- [src/ui/painter.rs](https://github.com/Rover1218/PixelPerch/blob/9163a7a7bdf76f8e5ee34ef0b7afb48ba615df3d/src/ui/painter.rs#L71)：按字号、字体、权重、对齐等缓存 text format；163–203 行复用格式；543、565 行测试构建原生 D2D/DWrite。Aevora 可采用共享字体资源的机制，但要定义字体/主题/设备丢失后的失效范围。
- [src/app.rs](https://github.com/Rover1218/PixelPerch/blob/9163a7a7bdf76f8e5ee34ef0b7afb48ba615df3d/src/app.rs#L124)：可见时才进行部分鼠标轮询；293 行歌词更新状态说明；1800 行附近切换可见；2198–2589 多个 timer，2897 有关闭/可见/播放中歌词 timer 测试。src/panels/mod.rs 219 行有 visibility callback；src/main.rs 126 行 Win32 消息循环。Aevora 可独立采用状态门控和可见性接口，保留已有歌源优先级/歌词时序。
- 预计集成成本中高：原生视觉材质和共享 painter 值得实验，不能直接引入其壁纸、通知、更新服务、全局钩子或多计时器架构。windows crate API 版本与 Aevora 当前 0.62.2 相差较大，直接复制会制造版本/维护成本。多个 timer 仍需独立审计，不能宣称原生必然接近零 CPU。

## 决策依据

三个项目均显示 Win32/Rust 原生绘制具备可行设计路径，Vitrine 增强了组件生命周期和版本化布局的参考，Wisp 提供 Dock 与 DWM 预览函数参考，PixelPerch 提供媒体可见性门控和原生样式参考。但它们未在本机进行统一功能范围运行测试，不能引用宣传数字作为 Aevora 的性能证据。本项目的独立 File Shelf 及 Orca 原生时钟原型应作为阶段性实测，保持正式桌面及当前事件/媒体后端不变，待 Phase 4 比较和用户确认再实施迁移。

# Phase 3 独立交叉核验（2026-12-21 14:09，本轮阶段记录）

本文件由 Codex 对 Orca 原生实验和自身 File Shelf 实验的原始数据做交叉核验，便于 Phase 4 讨论。Orca 仍在收尾，最终架构报告应结合其最新试验。

| 原型 | 采样文件（backup/v3/） | 样本/持续时间 | Private Bytes 中位 MiB | 最大归一化 CPU | 范围 |
|---|---|---:|---:|---:|---|
| 原生时钟 P0 | native-clock-60s.csv | 10 / 61.83 秒 | 39.755 | 0.0115% | 单独 Direct2D/DirectWrite 进程 |
| 原生 Tooltip 可见 P1 | native-tip-visible-60s.csv | 8 / 61.42 秒 | 35.195 | 0% | 独立显示原型 |
| 原生 Dock P2 | native-dock-visible-60s.csv | 10 / 61.86 秒 | 38.625 | 0% | 最小图标与窗口交互原型，不含完整媒体胶囊 |
| File Shelf P3 | file-shelf-lab/file-shelf-5min.csv | 45 / 301.50 秒 | 1.990 | 0.0101% | 裸 Win32/GDI/OLE，三项引用 |
| Tooltip 隐藏（后续懒初始化实验） | native-tip-hidden-30s.csv | 持续32.07秒 | 约 1.28（末样本） | 末样本0% | 原生渲染资源延迟创建，有可见时才初始化的价值 |

正式 Aevora 仍是已验证的稳定运行版（PID 35984，runtime/seelen-ui.exe），此前稳定空闲中位 572.1 MiB，同时 File Shelf 5 分钟实验中的正式进程树中位 714.81 MiB（14 个进程，现场用户/代理活动），不同负载不能直接比较或作为优化效果。

- P0/P1/P2 代码已编译成独立可执行文件，实际资源 CSV 存在；阶段截图有 native-clock-snapshot.png、native-tooltip-snapshot.png、native-dock-snapshot.png。截图包含原型离屏绘图，不能称为用户实际 Classic 全桌面验收。
- P3 已真实鼠标验证多文件 DoDragDrop→同窗口 IDropTarget；2 引用保持，Copy drop accepted。50 次是接口回调压力测试，尚未完成 50 次外部物理操作。外部 Shell 直接 Drop 诊断超时，见独立报告。
- 方案 A 当前只有源码优化提交，尚无同功能范围、同负载的独立新版完整测量证据。方案 C 尚未实现。
- 单组件进程约 35–40 MiB 的 D2D 私有开销说明直接为每个组件各建进程/设备并不合适；P3 裸 Win32 原型的低开销也不能拿来预测 D2D 共享宿主的完整成本。必须验证共享 D2D/DWrite/图标资源及隐藏资源回收。
- 推荐 Phase 4 选择混合原生方案 B 作为逐步实验和迁移路线，同时保留 A 的低风险优化作为可回退方案；正式渲染替换、上游模块删除与配置迁移尚需用户确认。
- 关键兼容风险：ad89d91 把 unstable WebView2 profile 合并。当前用户设置 unstableOptimizations=False，当前 profile 不改变；但其他旧用户的 gpu-unstable/no-gpu-unstable 中 localStorage 可能包含 Dock、歌词及音乐显示偏好。发布前必须设计配置导出/恢复或兼容策略。关闭现有 Wisp/PixelPerch 等研究项目不涉及生产引入，未复制外部实现。

独立原型不等价于当前产品完整功能范围，不能用这些数据计算虚假的最终 150 MB 或 50–100 MB 达标结论。应先建立共享宿主和可见性生命周期，逐组件恢复 Classic 视觉、媒体与 Dock 交互，再以同一口径做完整真实回归。

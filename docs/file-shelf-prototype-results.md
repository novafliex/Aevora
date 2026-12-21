# Aevora V3 P3 — File Shelf 原生接口实验

日期 2026-12-21，Phase 3 独立原型。正式运行版 PID 35984，运行路径 D:/Software/Aevora/runtime/seelen-ui.exe。本实验没有接入正式桌面、修改配置、变更壁纸、启动项或用户路径，也没有部署新版本。

## 1. 源码研究及取舍

使用用户指定的本地浅克隆和官方 Win32 文档，未复制外部实现。

| 项目 | 已读提交及源码 | 结论 |
|---|---|---|
| Holdem | [fcf03dd](https://github.com/iamzubin/holdem/tree/fcf03ddf2bd126d9580636e4b0849969f47bda19)，MIT，Zubin Choudhary。app/src-tauri/src/drop_target.rs（GetData/ReleaseStgMedium，DragEnter/DragOver，注册和释放目标），app/src-tauri/drag-patch/src/platform_impl/windows/mod.rs（拖出、DROPEFFECT 和文件对象构造） | 借鉴 OLE 资源所有权、格式协商及真实路径，不引入 Tauri 常驻运行时。Shell 目标可能要求比 CF_HDROP 更丰富的数据格式。 |
| ZenDesktop | [8371595](https://github.com/jaimitus/ZenDesktop/tree/8371595e24ae8ec2040a7655a8557b25a2291c13)，MIT，ZenDesktop Core Team。src/draghelper.rs、src/ui.rs（Win32/OLE/Direct2D、单线程 factory、32 位 DIB）、src/settings.rs（Direct2D + DirectWrite） | 原生文件收集和共享绘图设备是可研究方向。其拖放还支持 MOVE 等行为，Aevora 原型仅允许 COPY。生产集成需自行实现资源管理与视觉 Token。 |

Microsoft 官方 API：[CF_HDROP](https://learn.microsoft.com/en-us/windows/win32/shell/clipboard)、[DROPFILES](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/ns-shlobj_core-dropfiles)、[DoDragDrop](https://learn.microsoft.com/en-us/windows/win32/api/ole2/nf-ole2-dodragdrop)、[RegisterDragDrop](https://learn.microsoft.com/en-us/windows/win32/api/ole2/nf-ole2-registerdragdrop)、[SHCreateDataObject](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/nf-shlobj_core-shcreatedataobject)、[IShellItem::BindToHandler](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ishellitem-bindtohandler)。

未引入外部依赖或第三方源码。Win32 C++ 原型仅验证 OLE/系统 API 和裸原生窗口开销，可将通过验证的接口设计迁入 Aevora Rust Core。完整方案仍需 Rust 原生 Widget Engine、共享 Direct2D/DirectWrite 资源和安全数据模型。

## 2. 实现与运行

- source/prototypes/file-shelf-lab/ 独立构建，不加入根 Rust workspace；MSVC 2022 + Windows SDK，生成独立 console 测试程序和 GUI 程序。
- 原生 OLE STA、RegisterDragDrop/RevokeDragDrop、CF_HDROP、IDataObject、IDropTarget、IDropSource、DoDragDrop；仅提供 COPY，拒绝 MOVE，取消拖放不改变数据。
- 模型保存路径引用，不读取文件内容。Windows 大小写不敏感去重，最多 4096 个引用；可选中多项、删除引用、清空引用、按需检查本地路径；UNC 状态不主动探测。
- 无浏览器、后台服务、定时器或全局监听。PerMonitorV2 和 WM_DPICHANGED 代码已具备，实机屏幕 150%，未完成其他 DPI 矩阵。
- 本次 GUI 为原生 API 实验界面，包含暗色圆角按钮，但没有 Aevora 完整 Liquid Glass 折射或正式组件呈现；不能作为视觉重构验收。
- 测试窗口已关闭，正式桌面仍运行。

## 3. 实测功能

| 场景 | 结果 |
|---|---|
| 编译、启动、真实窗口 | 通过，实际截图 backup/v3/file-shelf-lab/native-shelf-final-window.png。 |
| 原生 CF_HDROP 的 Unicode 多路径往返 | 通过，实际传递路径列表，含中文名文件、文件夹和重复项。 |
| 50 次 OLE 接口回调序列 | 通过，实际构造 IDataObject，执行 DragEnter/DragOver/Drop，大小写变体去重后 3 项。不是 50 次鼠标拖放。 |
| MOVE 拒绝、COPY 协商、取消 | 接口测试通过，文件引用保持，未执行任何移动或删除源文件。 |
| 10 GiB 稀疏测试文件 | 逻辑长度前后均 10737418240 bytes，小文件 SHA256 不变，测试目录存在，未读取大文件内容。测试记录 file-shelf-interface-test.json。 |
| 文件属性刷新 | 最终自测试确认三项路径可读属性，目录类型正确。 |
| 真实外部 Windows Shell 文件夹目标（程序化） | **未通过**。实际绑定系统 folder IDropTarget，DragEnter 和 DragOver 可完成，但直接 Drop 调用超过 15 秒未返回，未生成目标文件，源文件存在。诊断进程已停止，复现脚本 test-shell-target.ps1。不能把 CF_HDROP 往返当成 Explorer 兼容完成。 |
| 实际鼠标拖动 | **同窗口多文件真实 OLE 拖放通过**。用户明确授权前台鼠标后，操作 Drag all → 独立原型接收区，UI 返回 Copy drop accepted，2 个引用保留（interactive-copy-accepted.png），实际 Check paths 按钮也通过。单行拖放第二次操作因 Windows 拒绝窗口激活而未发送输入。 |
| 外部 Explorer、浏览器、Office 鼠标拖放 | 仍未完成。此次工具只提供同窗口坐标拖放，且 Windows 已拒绝进一步激活。后续须逐项验证实际外部目标，必要时评估 Shell item array 数据对象作为兼容补充。 |
| 多组持久化、快捷键、摇晃呼出、组件库、DIY | 未接入正式产品，待 Phase 4 决策后按 Phase 5–7 实施。 |

本次测试文件位于独立 backup/v3/file-shelf-lab 下，未使用用户项目文件。原生窗口关闭后没有专属常驻进程。

## 4. 真实资源数据

最终 GUI 原型 PID 2144，3 项路径引用，2026-12-21 13:37–13:42 真实采集 45 轮，实际 301.5 秒（5.0 分钟）。同一时段同步统计完整正式 Aevora 进程树及服务。采样期间其他代理和用户应用工作，正式 Aevora 进程数 14–15，不能与历史 12 进程空闲基线直接作减法。没有清空工作集或依赖虚拟化指标。

| 指标 | 原生 File Shelf lab | 正式 Aevora 并行观察 |
|---|---:|---:|
| 私有内存中位数 | 1.99 MiB | 714.81 MiB |
| 私有内存 min/max | 1.99–2.18 MiB | 705.56–763.99 MiB |
| Working Set 中位数 | 13.96 MiB | 1213.71 MiB |
| Private Working Set 中位数 | 1.45 MiB | 426.635 MiB（44 样本） |
| 整机归一化 CPU 中位数 | 0% | 0.1776% |
| CPU 最大值 | 0.0101% | 0.3442% |
| GPU | 未发现该 PID 的 GPU Engine 计数器 | 采样 0% |
| 进程数 | 1 | 14 中位 |
| 线程数 | 1 中位（1–7） | 519 中位 |
| 句柄数 | 173 中位（173–181） | 7258 中位 |
| I/O 中位数 | 读/写 0 KiB/s | 读 18.67 / 写 18.72 KiB/s |

原始数据：D:/Software/Aevora/backup/v3/file-shelf-lab/file-shelf-5min.csv 和 file-shelf-5min-summary.json。所有指标由 sample.ps1 实际采样。第一版 84 秒中止样本另存 file-shelf-first-iteration.csv，仅供追溯。上述数字是功能受限的独立实验成本，不能当作 Aevora 完整原生化后的内存预测或长期稳定性结论。

## 5. 决策建议

保留现有正式桌面，V3 优先发展混合原生架构方案 B 的独立实验。在共享 Rust 核心里使用事件驱动 widget 生命周期、原生绘图和原生 OLE 能力，复杂设置继续按需 WebView。当前实验实证裸原生 File Shelf 开销很低，尚不能证明完整兼容性或正式渲染可替换。尤其应先补齐真实外部目标拖放验证，必要时使用 Shell item-array / CFSTR_SHELLIDLIST 增强兼容，保持默认复制效果，始终避免自动搬移原文件。

P0/P1/P2、方案 A 的同口径对照、长时间/全功能视觉回归和最终架构决策由 Orca 协作继续。正式渲染替换、重要模块裁剪及配置迁移依任务文档需要用户确认。


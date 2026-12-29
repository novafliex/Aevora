# Aevora Design & Micro-interaction References

This repository keeps a small set of long-term reference projects that help agents improve Aevora's real interaction
quality without importing another product's visual identity or runtime.

## Dawn UI

- Site: <https://dawnui.csuyincs.dpdns.org/>
- What it is: a collection of standalone micro-interactions, controls and motion examples (state feedback, springs,
  dynamic islands/capsules, Dock-like interactions, sliders, switches, selectors, drag/layout, media controls and
  system-control patterns).
- Status: **reference for principles only**. Dawn UI is not a runtime dependency, is not bundled with Aevora, and no
  Dawn UI code is currently copied into this repository.

### When to use it

Use Dawn UI research when a real Aevora surface has a concrete issue, for example:

- a control feels visually rough or has weak hover/pressed/active/disabled feedback;
- a panel, Dock, media capsule or slider transition is abrupt or unnatural;
- pointer interactions (drag, layout editing, sliders, toggles) lack forgiving motion or interruption behavior;
- a system control panel or command capsule needs clearer state communication;
- a component needs cheaper on-demand loading or animation performance improvements.

Do **not** start from Dawn UI when Aevora has no real user-facing need. Never add a new feature just because a
component in the reference looks interesting.

### Required workflow

1. **Verify the real problem in Aevora.** Reproduce it in the real app or a faithful test and write down the actual
   interaction/visual/performance gap.
2. **Find the closest reference component.** Prefer the simplest reference that addresses the gap; record its URL or
   component name in the task notes.
3. **Study the mechanism, not the skin.** Understand timing/spring parameters, state-machine transitions, pointer
   capture, accessibility and lazy-loading behavior. Do not paste demo HTML/CSS/JS or copy its visual theme.
4. **License check before copying anything.** Read the reference component's license and copyright header and the site
   license page. Record the result before sharing code. If copying is allowed, preserve the required copyright/license
   notice and add it to `THIRD_PARTY_NOTICES.md` or the relevant source header. If the license is unclear or
   incompatible with AGPL-3.0-or-later, do not copy code; implement the idea independently.
5. **Adapt to Aevora.** Use the existing React/Svelte/Tailwind/CSS-variable design tokens, Tauri commands/events and
   state stores. Keep Quiet Minimalism: restrained color, no decorative gradients/glass/glow in the settings center,
   no nested-card bloat, and keep real desktop material previews/configurations.
6. **Connect real state.** Every interaction must read and write real Aevora state or Windows state. Keep rollback,
   persistence, accessibility, keyboard/focus behavior and reduced-motion support. No demo-only code paths.
7. **Protect performance and native behavior.** Check that the change does not add runtime dependencies, duplicate
   WebViews/listeners, frequent polling, per-frame disk writes or GPU-heavy effects. Measure process tree CPU/memory,
   WebView process counts and UI responsiveness when relevant. Do not alter Windows native context menus, taskbar,
   snapping or global shortcut behavior.
8. **Verify and document.** Run type-check, lint, tests and a real app check; include before/after evidence (including
   screenshots or performance numbers where relevant) and list any unverified items.

### Reference index (high-value topics)

- Micro-interactions and state feedback: hover, press, toggle, completion and error feedback.
- Spring motion and natural transitions: interruptible, velocity-aware or critically damped motion for small surfaces.
- Dynamic control islands and capsules: Dock/media/status capsules with real states and overflow.
- Dock interactions: icon hover/launch/grouping and capacity behavior.
- Sliders, switches and selectors: keyboard, drag and value alignment behavior.
- Drag and component layout: drag handles, snapping, bounds and save/restore.
- Media playback controls and system control panels.
- On-demand component loading and animation performance budgets.

### Non-goals

- No wholesale design system replacement.
- No runtime import of Dawn UI or its CLI/MCP/registry.
- No fake controls or non-functional demos.
- No global refactor without a concrete, measured problem.

### 操作简化与验收

- 先记录用户完成任务需要的步骤。入口重复时优先合并，区分首次保存、覆盖、恢复与清空，明确作用范围和能否撤销。无需动效即可解决的问题直接简化。
- 折叠、开关和选择器以实际状态为准，检查键盘焦点、取消、失败重试、窄窗及减少动态效果。多屏操作要在切换目标后验证，尤其是拖放和异步回调。
- 仅在确有交互缺口时查阅 Dawn UI。记录具体参考、许可与性能证据。测试替身仅用于隔离测试，正式验收应注明真实 Windows、WebView 和模拟测试各自覆盖的范围。

#### 桌面设置回归用例

1. 手动布局文件不存在时，首次保存只执行一次保存命令。再次保存要确认覆盖，取消后原文件不变。模拟保存失败时，界面保留重试入口，不执行布局替换。
2. 只在存在对应备份时提供载入或恢复入口。重置位置和大小应保留组件与手动存档，替换组件或清空前要说明自动备份范围。
3. 由主屏切换到副屏后拖入单张图片，确认写入目标为副屏。受管理的屏幕不可直接覆盖。关闭轮换时隐藏间隔、随机和取色选项。
4. 以 Enter 和空格展开及收起设置，核对指示方向与原生 open 状态一致；系统要求减少动态效果时直接切换方向。

本次问题来自重复入口、容易混淆的操作名称和切屏后未更新的拖放回调，采用现有 React 状态与原生 details 即可解决。未使用 Dawn UI 源码或新增依赖。

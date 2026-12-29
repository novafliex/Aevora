# Aevora Project Development Norms / 项目长期开发规范

This file is the project-level guide for every development agent working on Aevora. Read it together with
`CONTRIBUTING.md`, `docs/aevora-brand.md` and the task-specific design documents. Project instructions take
precedence over general defaults. Keep this file concise and update it when a new long-term norm is agreed.

本文件是后续开发 Agent 在 Aevora 项目中工作的长期规范，与 `CONTRIBUTING.md`、`docs/aevora-brand.md` 及当前任务文档一起使用。

## 1. Product direction

- Aevora is first a lightweight, local, private personal desktop workspace for its owner. Complexity belongs in code and
  systems, not in user decisions.
- Keep the interface quiet, simple and robust; do not add features just to demonstrate technical ability.
- All controls and previews must be connected to real business state, persisted configuration and the real desktop.
  Demo logic, fake data and static-only previews are not accepted as finished work.
- Respect native Windows behavior by default: explorer context menus, taskbar, native window drag/snap, system
  shortcuts and settings must not be broken or unexpectedly replaced.
- Settings center follows **Quiet Minimalism · 静谧极简**: restrained black/gray/white surfaces, controlled spacing,
  Swiss typographic alignment, adaptive layouts and sparing dark-red emphasis. Keep desktop components' real material
  and glass configuration, but keep the settings center itself restrained.

## 2. Design and interaction reference: Dawn UI

Long-term reference: **Dawn UI** — <https://dawnui.csuyincs.dpdns.org/> (standalone micro-interactions, springs,
controls and component implementation ideas). Detailed workflow and checklist:
[`docs/aevora-design-references.md`](docs/aevora-design-references.md).

When an existing Aevora component has rough visuals, stiff interaction, unnatural motion or weak state feedback, an
agent may proactively study the relevant Dawn UI component and adapt the implementation principle to Aevora. Follow
these rules:

1. **Real need first.** Diagnose an actual Aevora usability or design problem before looking for a component. Do not
   add features or animation for display value.
2. **No wholesale adoption.** Do not import the Dawn UI component library, install its package, add a runtime
   dependency, or copy whole demo pages. Learn the principle and reimplement/adapt it with Aevora's existing
   React/Svelte/CSS/Tauri stack.
3. **Keep Aevora's identity.** Use Dawn UI for micro-interaction, state feedback, spring motion, layout and control
   craft ideas. Do not copy its visual style or introduce decorative effects that conflict with Quiet Minimalism.
4. **Real state only.** Any borrowed interaction must be wired to Aevora's real state, persistence, Tauri commands,
   Dock/media/system controls or widgets. Never replace real behavior with demo logic.
5. **Performance budget.** Animations and springs must be cheap and interruptible: prefer transform/opacity, keep
   components lazy/on-demand and visibility-aware, respect reduced-motion preferences, avoid high-frequency polling,
   duplicate WebViews/listeners, per-frame disk writes and GPU-heavy blur/shadow proliferation. Measure CPU, GPU
   process memory and WebView process counts when a change could affect them.
6. **Native Windows first.** Do not interfere with Explorer, taskbar, native snap/drag, global shortcuts or system
   dialogs. Aevora enhancements must remain opt-in and reversible.
7. **License check before referencing source.** Before copying or closely translating any code/snippet from Dawn UI or
   its component files, check the license of the component and the site, record the license and copyright notice, and
   keep required attribution (see `docs/aevora-brand.md` / `THIRD_PARTY_NOTICES.md`). If a component's license is
   missing, unclear or incompatible with Aevora's AGPL-3.0-or-later distribution, do not copy its code: study the
   interaction principle and write an independent implementation.
8. **Scope discipline.** Do not launch a global refactor because a reference is available. Apply changes only to the
   concrete page/control with a confirmed problem, keep diffs scoped, and preserve other tasks' uncommitted work.
9. **Record decisions.** In the task/PR notes state: the real problem, the reference component studied, what was
   changed, why it fits Aevora, and the result of type-check/tests/real-run/performance verification.

## 3. Engineering and verification expectations

- Use real builds and real runs on Windows for acceptance; browser mocks alone are not proof of desktop behavior.
- Run `npm run type-check`, `npm test`, `npx oxlint --deny-warnings` and applicable Rust tests for changed code; run a
  production UI build and real runtime check for UI/Rust changes when feasible.
- Keep configuration migration/rollback and archive/import safety intact; a failure must not silently overwrite user
  settings.
- Preserve single-writer ownership in shared working trees; coordinate through Orca when multiple agents are active and
  avoid concurrent heavy builds on the same machine.
- Never merge `main`, force-push, publish a Release or overwrite the user's installed build without explicit
  authorization. Keep user configs, wallpaper and system settings restorable.
- When a requested change is not verified, say so explicitly and list what remains.

<p align="center">
  <img src="src/static/icons/app/icon.svg" width="88" alt="Aevora logo" />
</p>

<h1 align="center">Aevora</h1>

<p align="center"><strong>Redefine Your Desktop.</strong><br />
English | <a href="README.zh-CN.md">简体中文</a></p>

<p align="center">
  <a href="https://github.com/novafliex/Aevora/releases/latest"><strong>Download Aevora 1.0.1 for Windows</strong></a><br />
  Windows 10/11 x64 · AGPL-3.0-or-later · Local-first
</p>

> Aevora is an independently maintained derivative of Seelen UI 2.8.13, developed and maintained by
> [Fliex](https://github.com/novafliex).
>
> Aevora is not affiliated with or endorsed by the original Seelen UI project.

Aevora is a quiet, local-first Windows desktop workspace. Version **1.0.1** brings the **Quiet Minimalism** settings
center, a default **Signature** desktop template with a native clock and two workspace groups, visual desktop editing,
an optional Dock and widget set, and a local-only build that avoids upstream telemetry, cloud sync, account login and
official auto-updates.

![Aevora Settings — Appearance](docs/assets/settings-appearance.png)

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/desktop-light.png" alt="Desktop settings — light theme" /></td>
    <td width="50%"><img src="docs/assets/screenshots/components-dark.png" alt="Components settings — dark theme" /></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/dock-dark.png" alt="Dock settings with live preview" /></td>
    <td><img src="docs/assets/screenshots/appearance-dark.png" alt="Appearance settings" /></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/interaction-dark.png" alt="Interaction settings" /></td>
    <td><img src="docs/assets/screenshots/system-dark.png" alt="System settings" /></td>
  </tr>
</table>

## What's new in 1.0.1

- **Lighter theme updates** — only active theme settings, theme resources and system colors rebuild styles; date
  variables update at minute boundaries, cache calendar names per day and pause while hidden.
- **More reliable Dock activation** — native window and tray reconciliation before launching pinned apps, fail-closed
  probes, coalesced repeated clicks and refreshed pending-launch tracking.
- **Workspace entry fixes** — accepts `host:port` and URL/path forms, with retry feedback scoped to the failed action.
- **Refreshed optional widgets** — Notes, Calendar, Todo, Performance Monitor and Focus Timer bundles rebuilt with the
  updated library.

## Aevora 1.0.0 highlights

- **Quiet Minimalism settings center** — six focused pages (Desktop, Components, Dock, Appearance, Interaction, System),
  aligned sidebar branding, light / dark / system themes and auto-save.
- **Signature default desktop** — a native clock in the top-left with a large time, red accent bar and full English date
  (for example `Sunday, 20 December 2026`), plus two workspace groups (3 top / 4 bottom) with resolution-relative sizing.
  Existing wallpapers, layouts, workspaces and Dock settings are kept when upgrading.
- **Real-state controls** — selected-display wallpaper preview, a live Dock preview that matches the real Dock,
  component enable/disable that keeps instances, a searchable component library, workspace manager and settings
  archive / import / export / reset.
- **Refreshed identity** — the split-arch-and-dot logo across the settings center, tray, installer, executable and startup
  resources, with product version `1.0.1`.

## Features

| Area                       | What you get                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Settings center**        | Quiet Minimalism shell with Desktop, Components, Dock, Appearance, Interaction and System pages; auto-save; light / dark / system modes; aligned sidebar brand header.                                                  |
| **Default desktop**        | Signature template enabled on first run: native clock with English full date, two workspace groups, relative sizing for any resolution or DPI. Classic layout remains available for existing users.                      |
| **Components**             | Searchable component library with real shape previews, enable/disable switches, instance counts, Edit position and Workspaces manager.                                                    |
| **Appearance & wallpaper** | Theme and accent controls, live glass opacity (40–100%) applied to Aevora cards, native Windows wallpaper picker with per-display preview, fill modes, backup and restore.                                               |
| **Desktop layout editing** | Right-click the desktop for the Aevora menu; enter visual edit mode to move/resize widgets with 8 px grid and edge snapping, guides, undo/redo, reset, hide selected widget and persistent layout overrides.             |
| **Optional widgets**       | Notes, Calendar, Todo, Performance Monitor and Focus Timer are bundled in the installer. They are disabled by default; enable them in **Settings → Components**. User widgets override bundled widgets with the same ID. |
| **Dock & shell**           | Seelen UI-compatible Dock/toolbar/media/window-manager resources, plus Aevora Dock capacity/overflow work, auto-hide recovery and desktop widget z-order fixes.                                                          |
| **Local-only build**       | The `fliex-local` release mode disables upstream telemetry, cloud backup, account login, Discord RPC, official update checks and official resource-store downloads.                                                      |
| **Resource system**        | Widgets, themes, plugins, icon packs and wallpapers use the Seelen UI resource model (`@username/resource`). Existing compatible resources and configurations continue to work.                                          |

### Plugin Manager

In **Settings → Plugins**, search by name, description or ID. Place toolbar and Dock plugins on the left, in the
center or on the right. Choose **Hidden** to remove an entry without uninstalling the plugin. Monitor and workspace
overrides take precedence over the default window layout. A disabled host retains its settings until enabled.

### Optional Widgets

| Widget          | What it does                                                               |
| --------------- | -------------------------------------------------------------------------- |
| **Notes**       | Title and text save automatically or immediately with Ctrl+S. |
| **Calendar**    | Select a date to add a short entry. Clear the text to remove the marker. |
| **Todo**        | Add, edit and check off tasks. Undo up to 20 deletions in the current session. |
| **Performance** | CPU and memory readouts update independently with system events. |
| **Focus**       | A 25/5 minute timer with restart recovery and a daily completion count. |

Widgets save locally. Click a failed save to retry. A failed read protects the existing file from edits until it can be loaded.

<p>
  <img src="docs/assets/widget-performance.png" width="300" alt="Performance Monitor widget" />
  <img src="docs/assets/widget-focus.png" width="300" alt="Focus Timer widget" />
</p>

## Relationship to Seelen UI

Aevora is a **derivative**, not an official Seelen UI release. It retains the upstream Git history, AGPL license,
copyright notices and third-party attributions.

- **Base:** Seelen UI 2.8.13 (upstream commit `f3b80ed`).
- **Added / changed by Aevora:** Quiet Minimalism settings center, Signature default desktop template, glass opacity,
  native desktop menu and visual edit mode, wallpaper backup/restore, optional desktop widgets, local-only build gates,
  Dock and media fixes, split-arch-and-dot branding, documentation and packaging cleanup.

## Install

- **Installer:** [Aevora 1.0.1 for Windows x64](https://github.com/novafliex/Aevora/releases/latest) (unsigned build).
- **Requirements:** Windows 10/11 x64 and the Microsoft Edge WebView2 Runtime.
- Installs to `Fliex\Aevora Desktop`; the supervisor uses `\Aevora\Aevora Service`; settings open through `aevora://settings`.
- Exit legacy Aevora and Seelen UI before launching. Windows remains the default desktop; switch with the tray menu,
  `aevora-cli desktop aevora` or `aevora-cli desktop windows`. Open settings with `aevora-cli settings`.
- Uninstalling keeps user profiles. Existing profiles are not moved automatically; see
  [phase gates and migration](docs/roadmap.md).

## Build from Source

### Prerequisites

- Windows 10/11 x64 with WebView2 Runtime
- [Node.js 24](https://nodejs.org/) and npm
- Rust `nightly-2026-05-22` with the `x86_64-pc-windows-msvc` target (selected by `rust-toolchain.toml`)
- Visual Studio Build Tools with the MSVC C++ toolchain and Windows SDK
- PowerShell (Windows PowerShell 5.1 or PowerShell 7)

### Build

```powershell
npm ci
.\fliex\build.ps1
```

`fliex/build.ps1` builds the frontend bundles, custom Svelte bundles, then compiles `aevora.exe`, `aevora-cli.exe`,
`aevora-service.exe` and `aevora_hook.dll` in release mode with `--features custom-protocol,fliex-local --locked`. Outputs are
written to `target/release/`; the build log defaults to `target/aevora-build.log`.

Useful variants:

```powershell
# Rebuild Rust only, reusing the current dist/
.\fliex\build.ps1 -SkipUi

# Frontend checks/tests
npm run type-check
npm test
npx oxlint

# Rust checks/tests (with the pinned toolchain)
cargo check --locked
cargo test --locked
```

Optional widget bundles in `src/static/widgets/aevora-*` are built from `fliex/desktop-widget-source/<name>/`:

```powershell
node fliex/desktop-widget-source/notes/build.mjs
node fliex/desktop-widget-source/calendar/build.mjs
node fliex/desktop-widget-source/todo/build.mjs
node fliex/desktop-widget-source/performance/build.mjs
node fliex/desktop-widget-source/focus/build.mjs
```

The build requires network access (or a populated npm/Cargo cache) for dependencies. No machine-specific paths are
required. Maintainer build/deploy helper details are in [`fliex/README.md`](fliex/README.md).

## Tech Stack

- **Backend:** Rust 1.97 nightly, Tauri 2, Tokio, Windows APIs/WinRT, `windows-rs`, `sysinfo`, Salvo HTTP server bound
  to `127.0.0.1`
- **Frontend:** React/Preact, TypeScript, Svelte 5, Vite-free esbuild bundling, antd primitives, `@preact/signals`
- **Packaging:** Cargo workspace, npm workspaces, Tauri NSIS installer, NSIS hooks
- **Resources:** Seelen UI-compatible widget/theme/plugin YAML and `aevora-cli` CLI

## Data, Privacy & Security

- **Data directories:** `%APPDATA%\com.novafliex.aevora` (settings, themes, widgets, wallpapers, widget data),
  `%LOCALAPPDATA%\com.novafliex.aevora` (cache, WebView2 profile, `logs\Aevora.log`), `%TEMP%\com.novafliex.aevora`.
- **Optional overrides:** `AEVORA_DATA_DIR`, `AEVORA_CACHE_DIR`, `AEVORA_TEMP_DIR` accept absolute paths different from
  the defaults. Existing profiles are not moved automatically.
- **Aevora state files:** `aevora-appearance.json`, `aevora-desktop-edit.json`, `aevora-wallpaper.json`,
  `aevora-layouts.json` under the app data directory.
- **Local-only behavior:** no upstream telemetry, cloud sync, account login, Discord RPC, official updater or official
  resource-store downloads in `fliex-local` builds. See [`docs/architecture.md`](docs/architecture.md).
- **Report vulnerabilities privately:** follow [`SECURITY.md`](SECURITY.md); do not post secrets or personal data in
  public issues.

## Documentation

- [Architecture overview](docs/architecture.md)
- [Branding, licensing & compatibility identifiers](docs/aevora-brand.md)
- [Windows acceptance checklist and unsigned test build workflow (中文)](docs/windows-acceptance-2026-12-27.md)
- [Performance measurements & methodology](docs/performance.md)
- [Repository audit report & verification status](docs/audit-report.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md) · [Notice](NOTICE) · [License](LICENSE)
- [Developer guides](documentation/) (resources, widgets, themes, plugins, design system)
- [Upstream Seelen UI changelog](docs/upstream-changelog.md) · [Aevora changelog](CHANGELOG.md)

## Contributing

Bug reports, documentation fixes and focused pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) first. Do not include personal paths, screenshots of private desktops,
credentials or user profiles in issues or commits. Security reports go through [`SECURITY.md`](SECURITY.md).

## License & Upstream Thanks

- **License:** [GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`).
- **Upstream project:** [Seelen UI](https://github.com/eythaann/Seelen-UI) by eythaann and contributors. Thank you to
  the upstream authors and all contributors whose work Aevora builds upon.
- **Upstream copyright:** Copyright © 2024 eythaann and Seelen UI contributors.
- **Aevora modifications:** Copyright © 2026 Fliex.
- **Third-party components:** see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), [`NOTICE`](NOTICE) and
  [`src/static/fliex/qrc2lrc-LICENSE`](src/static/fliex/qrc2lrc-LICENSE).

Aevora is not affiliated with or endorsed by the Seelen UI project. If you redistribute Aevora binaries, comply with
AGPL-3.0-or-later and the bundled third-party licenses.

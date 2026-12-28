<p align="center">
  <img src="src/static/icons/app/icon.svg" width="96" alt="Aevora logo" />
</p>

<h1 align="center">Aevora</h1>

<p align="center"><strong>Redefine Your Desktop.</strong><br />
English | <a href="README.zh-CN.md">简体中文</a></p>

> Aevora is an independently maintained derivative of Seelen UI 2.8.13, developed and maintained by
> [Fliex](https://github.com/novafliex).
>
> Aevora is not affiliated with or endorsed by the original Seelen UI project.

Aevora is a Windows desktop shell and personalization workspace. It keeps the Seelen UI resource/widget ecosystem while
adding a redesigned settings center, visual desktop editing, optional desktop widgets, glass opacity controls,
Dock/media fixes, and a local-only build mode that avoids upstream telemetry, cloud sync, account login and official
auto-updates.

**License:** AGPL-3.0-or-later · **Platform:** Windows 10/11 x64 · **Downloads:**
[GitHub Releases](https://github.com/novafliex/Aevora/releases)

![Aevora Settings — Appearance](docs/assets/settings-appearance.png)

## Features

| Area                       | What you get                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Settings center**        | Redesigned desktop shell with Desktop, Components, Dock, Appearance, Interaction, System, Plugin Manager and Experimental pages; auto-save; light / dark / system modes.                                                 |
| **Appearance & wallpaper** | Theme and accent controls, live glass opacity (40–100%) applied to Aevora cards, native Windows wallpaper picker with fill modes, backup and restore.                                                                    |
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
- **Added / changed by Aevora:** settings center redesign, glass opacity, native desktop menu and visual edit mode,
  wallpaper backup/restore, optional desktop widgets, local-only build gates, Dock and media fixes, documentation and
  packaging cleanup.

## Independent build status

Unsigned internal test build. Older public installers can still share Seelen UI identifiers.
The installation directory is Fliex\Aevora Desktop. The supervisor uses \Aevora\Aevora Service.
Exit legacy Aevora and Seelen UI before launching. Windows remains the default desktop.
Use the tray menu, `aevora://settings`, `aevora-cli settings`, `aevora-cli desktop aevora` or
`aevora-cli desktop windows`. Uninstall retains profiles. Plan optional migration **before first launch**.
See [phase gates and migration](docs/roadmap.md). No automatic import or replacement of existing data.
Resource keys, JS package names and serialized events remain compatible.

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

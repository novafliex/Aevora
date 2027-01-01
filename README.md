<h1 align="center"><img src="src/static/icons/app/icon.svg" width="36" align="absmiddle" alt="" /> Aevora</h1>

<p align="center">Group apps, files and links by project. Switch back to your Windows desktop at any time.</p>

<p align="center">
  <a href="https://github.com/novafliex/Aevora/releases/tag/v1.0.2-aevora.1"><strong>Download Aevora 1.0.2 for Windows (pre-release)</strong></a>
  &nbsp; · &nbsp; <a href="changelog.md">Changelog</a>
  &nbsp; · &nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="docs/assets/studio-dark.png" width="760" alt="Aevora desktop, workspaces and Dock in dark mode" />
</p>

<details>
<summary>View light mode</summary>

<p align="center">
  <img src="docs/assets/studio-light.png" width="760" alt="Aevora desktop, workspaces and Dock in light mode" />
</p>

</details>

## Get started

1. **Install.** Choose the Windows 10 / 11 x64 installer from Releases. Exit older copies of Aevora and Seelen UI first. Microsoft Edge WebView2 Runtime is required. Pre-release installers are unsigned.
2. **Switch desktops.** Open Aevora from the system tray and select the Aevora desktop. Use the same menu to return to Windows.
3. **Set up a workspace.** In **Settings → Components**, open the workspace manager. Give the group a name and add your editor, project folder and documentation link so you can find them together next time.

## Make the desktop yours

**Arrange each display.** Select a monitor to see its wallpaper and widget positions. Choose **Edit desktop** to move or resize widgets. Snap them to the edges, then preview the layout.

**Find the right window.** Pin an app to the Dock and pick a window from its previews. While music plays, check the track, switch players or open desktop lyrics.

**Match Windows or pick a theme.** In **Appearance**, choose light, dark or the system theme. Adjust the accent and card opacity independently of the Windows accent color.

<details>
<summary>Notes, Calendar, Todo, Performance and Focus</summary>

| Widget          | What it does                                                               |
| --------------- | -------------------------------------------------------------------------- |
| **Notes**       | Title and text save automatically or immediately with Ctrl+S. |
| **Calendar**    | Select a date to add a short entry. Clear the text to remove the marker. |
| **Todo**        | Add, edit and check off tasks. Undo up to 20 deletions in the current session. |
| **Performance** | CPU and memory readouts update independently with system events. |
| **Focus**       | A 25/5 minute timer with restart recovery and a daily completion count. |

Widgets save locally. Click a failed save to retry. A failed read protects the existing file from edits until it can be loaded.

</details>

<details>
<summary>Manage plugins and layouts</summary>

In **Settings → Plugins**, search by name, description or ID. Place toolbar and Dock plugins on the left, in the
center or on the right. Choose **Hidden** to remove an entry without uninstalling the plugin. Monitor and workspace
overrides take precedence over the default window layout. A disabled host retains its settings until enabled.

</details>

### Playback in the 1.0.2 pre-release

When two browser tabs play audio, you can select one as the source. Controls stay with that session when playback pauses or the tabs change order. Closing the tab discards late lyrics for that session. Seeking is disabled if the player provides no usable timeline.

### Installer, desktop editing and Dock fixes in the 1.0.2 pre-release

- **Safe in-place upgrades and repairs.** Upgrading or repairing an existing install replaces only confirmed
  Aevora-owned files in place. Residue left when an older uninstaller cleared its registration (`static` and
  `uninstall.exe`) is recognized as Aevora data instead of blocking the installer. Failed staging or service
  registration restores the previous files, interrupted updates recover on the next run, and unknown folders, Seelen
  UI installs, profiles, wallpapers, Dock, widgets and workspaces stay intact.
- **More reliable desktop editing and previews.** Opening the desktop editor reads cached native widget handles
  instead of waiting on the Tauri main loop, reports an error if the overlay cannot start instead of closing Settings
  behind it, and logs startup timing. Desktop Studio workspace previews now size icons, titles and spacing from the
  real monitor bounds and workspace configuration so they match the desktop proportions.
- **Dock tray restore.** Revealing a hidden window waits until it is actually visible and unminimized and confirms the
  foreground switch; failed activation is treated as failure and reconciled with the native resolver instead of
  cold-launching shell-backed apps twice. Automated regression tests cover these paths; the 20-round real-desktop
  acceptance on the rebuilt package is still pending.

## Local data and privacy

Settings, workspaces and widget data stay on this PC. Uninstalling keeps your profile. The default `fliex-local` build disables upstream telemetry, sign-in, cloud sync and automatic updates. Download updates from Releases.

<details>
<summary>Data locations and CLI shortcuts</summary>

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

Open settings from the tray or via `aevora://settings`. The CLI offers the same shortcuts.

```powershell
aevora-cli settings
aevora-cli desktop aevora
aevora-cli desktop windows
```

</details>

## Development

<details>
<summary>Build and test from source</summary>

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

</details>

<details>
<summary>Project documentation and contribution guide</summary>

- [Architecture overview](docs/architecture.md)
- [Branding, licensing & compatibility identifiers](docs/aevora-brand.md)
- [Windows acceptance checklist and unsigned test build workflow (中文)](docs/windows-acceptance-2026-12-27.md)
- [Performance measurements & methodology](docs/performance.md)
- [Repository audit report & verification status](docs/audit-report.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md) · [Notice](NOTICE) · [License](LICENSE)
- [Developer guides](documentation/) (resources, widgets, themes, plugins, design system)
- [Upstream Seelen UI changelog](docs/upstream-changelog.md) · [Aevora changelog](changelog.md)

## Contributing

Bug reports, documentation fixes and focused pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) first. Do not include personal paths, screenshots of private desktops,
credentials or user profiles in issues or commits. Security reports go through [`SECURITY.md`](SECURITY.md).

</details>

## License & Upstream Thanks

[Fliex](https://github.com/novafliex) independently maintains Aevora as a derivative of Seelen UI 2.8.13 (`f3b80ed`).

- **License:** [GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`).
- **Upstream project:** [Seelen UI](https://github.com/eythaann/Seelen-UI) by eythaann and contributors. Thank you to
  the upstream authors and all contributors whose work Aevora builds upon.
- **Upstream copyright:** Copyright © 2024 eythaann and Seelen UI contributors.
- **Aevora modifications:** Copyright © 2026 Fliex.
- **Third-party components:** see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), [`NOTICE`](NOTICE) and
  [`src/static/fliex/qrc2lrc-LICENSE`](src/static/fliex/qrc2lrc-LICENSE).

Aevora is not affiliated with or endorsed by the Seelen UI project. If you redistribute Aevora binaries, comply with
AGPL-3.0-or-later and the bundled third-party licenses.

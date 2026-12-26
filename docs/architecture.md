# Architecture Overview

Aevora is a Windows desktop shell and personalization suite built with **Rust + Tauri 2** on the backend and **React /
Preact / Svelte** on the frontend. It is derived from Seelen UI 2.8.13 and keeps the upstream resource, widget, theme
and plugin model for compatibility.

## 1. High-Level Layout

| Path                     | Responsibility                                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/background/`        | Rust background process: Tauri app setup, system modules, widgets, events/HTTP server, Windows integration, Aevora-specific modules (`aevora_*.rs`, `native_ui/`, `widgets/aevora_engine/`) |
| `src/service/`           | Windows service/supervisor components (`aevora-service`)                                                                                                                                       |
| `src/slu/`               | CLI client (`aevora-cli`) for desktop switching, widgets, resources and settings                                                                                                                   |
| `src/hook_dll/`          | Native taskbar hook DLL (`aevora_hook.dll`)                                                                                                                                                       |
| `src/ui/react/settings/` | Aevora settings center (React + Preact signals + antd primitives)                                                                                                                           |
| `src/ui/svelte/`         | Widgets and panels (Dock/`weg`, toolbar, context menu, quick settings, network/bluetooth/media panels, window manager)                                                                      |
| `src/static/`            | Bundled resources: themes, widgets (including optional `aevora-*` widgets), plugins, icons                                                                                                  |
| `libs/`                  | Shared Rust/TypeScript crates and libraries (`@seelen-ui/lib`, IPC, positioning, utilities, widget-shared UI helpers)                                                                       |
| `fliex/`                 | Optional widget sources/build scripts and maintainer build/deploy helpers                                                                                                                   |
| `documentation/`         | Developer guides for resources, themes, widgets, plugins and the design system                                                                                                              |
| `docs/`                  | Project documentation, brand/licensing notes, performance measurements and audit report                                                                                                     |

## 2. Aevora Additions

- **Settings center** (`src/ui/react/settings/`): eight primary pages (Desktop, Components, Dock, Appearance,
  Interaction, System, Plugin Manager, Experimental), auto-save, light/dark/system appearance mode, glass opacity,
  native Windows wallpaper selection with backup/restore, configuration export, and entry points to the legacy resource
  pages.
- **Glass opacity** (`src/background/aevora_appearance.rs`): persisted in `aevora-appearance.json` as `{ "version": 1,
  "glassOpacity": 40..100 }`; live updates are pushed to open webviews via the `--aevora-glass` CSS variable.
- **Desktop interactions** (`src/background/aevora_desktop.rs`): native desktop context menu and visual edit mode (move,
  resize, 8 px grid/edge snapping, undo/redo, reset, hide selected widget, Escape to finish). Overrides are stored in
  `aevora-desktop-edit.json` (`overrides` / `defaults`). Desktop widgets are kept below normal windows.
- **Wallpaper control** (`src/background/aevora_wallpaper.rs`): uses `IDesktopWallpaper`; stores a private backup copy
  of the original wallpaper before the first change, and restores it (with a stable fallback path if the original is
  removed).
- **Tray-resident desktop switcher** (`src/background/aevora_tray.rs`): starts on the native Windows desktop in tray
  mode; the tray menu switches to the Aevora desktop (`aevora-cli desktop aevora`), opens settings, or exits.
- **Local build mode** (`fliex-local` cargo feature): see below.
- **Optional desktop widgets**: `aevora-notes`, `aevora-calendar`, `aevora-todo`, `aevora-performance`, `aevora-focus`.
  Sources are in `fliex/desktop-widget-source/<name>/`; built bundles are committed to `src/static/widgets/aevora-*` so
  installation does not require a Node build. They are disabled by default and can be enabled individually under
  **Settings → Components**. Data is stored locally via the widget file commands.
- **Performance/maintenance fixes**: shared WebView2 renderer behind the `unstable_optimizations` experiment, low-memory
  target for hidden WebViews, lazy panels closing after a short delay (`closeOnHideDelayMs`), reduced desktop liveness
  probing (30 s), event-driven cursors/media, and a quiet missing-translation fallback.

## 3. Local-Only Behavior (`fliex-local`)

The release build enables the `custom-protocol,fliex-local` features. In this mode:

- Telemetry startup (`src/background/telemetry.rs`), cloud backup sync (`backups/`), account login/callback
  (`session/`), Discord RPC (`utils/discord.rs`), and official
  resource-store URI downloads (`cli/uri/mod.rs`) return early / refuse to contact upstream services.
- Static resources are verified against an embedded SHA-256 manifest; official minisign update signatures are not used.
  Logging defaults to `Info` to reduce overhead.
- The local HTTP/event server binds only to `127.0.0.1` (`src/background/server/http/mod.rs`).
- Some network/user-agent code paths still exist for upstream compatibility but are unreachable under `fliex-local`;
  normal user actions such as opening a captive-portal URL, a web search, or the explicit CLI translation command may
  still open external endpoints.

## 4. Data & Compatibility

Independent defaults:

| Purpose                                            | Path                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| Settings, themes, widgets, wallpapers, widget data | `%APPDATA%\com.novafliex.aevora`                                                |
| Cache and WebView2 user data                       | `%LOCALAPPDATA%\com.novafliex.aevora`                                           |
| Logs                                               | `%LOCALAPPDATA%\com.novafliex.aevora\logs` (`Aevora.log`, `Aevora Service.log`) |
| Temporary files                                    | `%TEMP%\com.novafliex.aevora`                                                   |
| Startup task                                       | `\Aevora\Aevora Service` (`aevora-service.exe`)                                 |

Read-only opt-in path overrides accept absolute paths different from the defaults: `AEVORA_DATA_DIR`,
`AEVORA_CACHE_DIR`, `AEVORA_TEMP_DIR`. They do not move existing profiles.

Aevora-specific state files live in `%APPDATA%\com.novafliex.aevora`: `aevora-appearance.json`,
`aevora-desktop-edit.json`, `aevora-wallpaper.json`, `aevora-layouts.json` (native layout engine). Optional widget state
is stored through widget file commands in the app data `data` directory (`local-aevora-*`).

See [ADR 001](roadmap.md) for side-by-side installation, startup conflicts and profile recovery.

## 5. Widget Loading & Enablement

- `ResourceManager` loads bundled widgets before user widgets. User overrides are limited to non-reserved IDs
  (`src/background/resources/mod.rs`).
- Default enablement: widgets in `@seelen/*` that are not legacy loaders are enabled by default; optional
  `@local/aevora-*` widgets and other user/bundled resources are disabled until explicitly enabled. Explicit values in
  `settings.json` (`byWidget[id].enabled`) always win.
- Widget liveness probes: 5 s for general lazy widgets, 30 s for desktop widgets; hidden WebViews skip liveness pings.
  Hidden non-critical `@seelen/*` widgets use WebView2's low memory target.
- WebView2 flags: shared renderer (`--process-per-site`) only when `unstableOptimizations` is enabled; GPU args keep
  hardware compositing while disabling extra zero-copy/OOP rasterization and video decode for tiny widgets.

## 6. Build Pipeline

1. `npm ci` installs Node dependencies and builds `@seelen-ui/lib`.
2. `npm run build:ui -- --production` bundles the React/Svelte/vanilla frontends into `dist/`.
3. `node build-custom.mjs` bundles custom Svelte builds (`weg`, `media-popup`, `context-menu`, `fancy-toolbar`) and
   syncs translations.
4. `fliex/build.ps1` runs the UI build (unless `-SkipUi`), then `cargo build --release --locked` for `aevora`, `aevora-cli`,
   `aevora-service` with `custom-protocol,fliex-local`, and `sluhk`.
5. `src/build.rs` writes `SHA256SUMS`/embedded manifest and stages `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` next to
   the release binaries for installer packaging.

See [`README.md`](../README.md) for user-facing setup and build commands, and [`docs/performance.md`](performance.md)
for measured results and methodology.

## 7. Security Notes & Residual Risks

- Installer is unsigned; verify release SHA-256 values.
- The CSP limits scripts to local and blob modules. File assets cover app resources, data, cache and
  selected image formats. Arbitrary raster paths remain a compatibility exception pending a scoped picker.
- Only /events is served. The first token request binds a loopback port assigned by Windows. Webviews
  authenticate with a per-window token and an exact permitted Origin. Teardown revokes the token.
  The public ping, resource and Scalar endpoints are retired. No CORS grant is issued.
- Settings-only mutations check the caller. Reserved system widget identities and internal loaders
  cannot be shadowed by user sources. These checks do not constitute full third-party sandboxing.
- The mouse hook is registered on demand for the Aevora desktop and released on return to Windows.
- Updates are manual. The embedded file manifest verifies resources against the current executable.
  It cannot establish publisher identity. GUI and installation gates are tracked in [the roadmap](roadmap.md).

## 8. Developer Documentation

The guides under [`documentation/`](../documentation/) describe the resource system, widget/theme/plugin authoring, the
design system and the widget JS API. They were inherited from upstream Seelen UI 2.8.13 and updated for Aevora branding;
upstream attribution remains in [`NOTICE`](../NOTICE) and [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

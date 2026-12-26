# Aevora Branding, Licensing & Attribution / 品牌、许可与署名

- Project: **Aevora** — an independently maintained derivative of Seelen UI 2.8.13
- Maintainer: **Fliex** ([@novafliex](https://github.com/novafliex))
- Repository: <https://github.com/novafliex/Aevora>
- Upstream: [Seelen UI](https://github.com/eythaann/Seelen-UI), baseline `2.8.13` (upstream commit `f3b80ed`)
- License: **AGPL-3.0-or-later** (root [`LICENSE`](../LICENSE) is the upstream AGPL-3.0 text, preserved)

## 1. Official Independence Statement

> Aevora is an independently maintained derivative of Seelen UI, developed and maintained by Fliex. It provides a
> redesigned settings center, desktop widgets, visual desktop layout editing, a dynamic Dock, and local-only defaults
> that disable upstream telemetry, cloud sync, account login and official updates.
>
> Aevora is not affiliated with or endorsed by the original Seelen UI project.

Aevora is not an official Seelen UI release. It does not claim upstream code, artwork or third-party work as original
Fliex work. Upstream code and assets remain under their original licenses and attribution.

## 2. Copyright & License Map

| Item                                                                        | Copyright / attribution                              | License / note                                                                                                                                                               |
| --------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seelen UI 2.8.13 (upstream baseline)                                        | Copyright © 2024 eythaann and Seelen UI contributors | AGPL-3.0-or-later; root `LICENSE` retained unchanged; full upstream history in Git                                                                                           |
| Aevora modifications and additions                                          | Copyright © 2026 Fliex                               | AGPL-3.0-or-later; distributed under the same project license                                                                                                                |
| Aevora artwork (logo, app/installer icons, installer banner, settings logo) | Aevora project                                       | Original artwork; no upstream Seelen UI logo vector/bitmap is used. Uses the system Segoe UI font only for rasterizing the installer banner; no font files are redistributed |
| `qrc2lrc.exe` (QQ Music QRC → LRC helper)                                   | Copyright © 2026 jkbhuan                             | MIT; license text in [`src/static/fliex/qrc2lrc-LICENSE`](../src/static/fliex/qrc2lrc-LICENSE); bundled under `static/fliex/`                                                |
| Other bundled themes, widgets, icons and upstream screenshots/history       | Upstream Seelen UI contributors                      | AGPL-3.0-or-later (upstream documentation images were removed from the current tree)                                                                                         |
| Rust crates, Node packages, Tauri, WebView2                                 | Respective authors                                   | See [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)                                                                                                                    |

All workspace manifests declare `AGPL-3.0-or-later`: root `package.json`, `libs/core/package.json` (package
`@seelen-ui/lib`), `src/Cargo.toml` and the other Rust workspace crates.

### Distribution Obligations (AGPL-3.0-or-later)

When distributing binaries or an installer, provide or clearly offer the corresponding source code (including Aevora
modifications and build materials), retain `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md`, preserve upstream
attribution, and include third-party license texts required by the bundled components. The Aevora installer copies
`LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` into the installation directory; `qrc2lrc-LICENSE` is part of the
bundled static resources. This section is a project summary, not legal advice.

## 3. User-Visible Branding vs Compatibility Identifiers

User-visible branding is **Aevora** (product name, window titles, settings center, tray labels, installer display name,
log file names, `productName` in `src/tauri.conf.json`, `name` in `package.json`, etc.).

The following internal identifiers intentionally keep upstream values to avoid breaking existing installations,
serialized state, IPC contracts and resources:

| Identifier                             | Current value                                                                                          | Reason                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Tauri application identifier           | `com.seelen.seelen-ui`                                                                                 | Preserves WebView2 profile and `%APPDATA%` / `%LOCALAPPDATA%` data paths; changing it requires a separate data migration  |
| Binaries                               | `seelen-ui.exe`, `slu.exe`, `slu-service.exe`, `sluhk.dll`                                             | Scheduled task, scripts, injection hooks, CLI compatibility                                                               |
| Cargo crates / TS package              | `seelen-ui`, `seelen-core`, `slu-ipc`, `slu-utils`, `@seelen-ui/lib`                                   | Internal package/API compatibility                                                                                        |
| IPC commands, events, protocols        | `SeelenCommand`, `SeelenEvent`, `slu_*`                                                                | Frontend/backend and plugin API compatibility                                                                             |
| Scheduled task / service identity      | `\Seelen\Seelen UI Service`, `slu-service.exe`                                                         | Existing startup task and service upgrades                                                                                |
| Registry keys                          | `HKCU/HKLM\Software\Seelen\Seelen UI`                                                                  | Install location, installer language, existing upgrade metadata                                                           |
| Single-instance mutexes                | `Local\Seelen-UI-Instance-*`, `Local\Seelen-UI-Service-Instance-*`                                     | Must match existing process supervision                                                                                   |
| Data / cache directories               | `%APPDATA%\com.seelen.seelen-ui`, `%LOCALAPPDATA%\com.seelen.seelen-ui`, `%TEMP%\com.seelen.seelen-ui` | Preserve user settings and data; optional absolute overrides via `AEVORA_DATA_DIR`, `AEVORA_CACHE_DIR`, `AEVORA_TEMP_DIR` |
| Deep-link scheme                       | `seelen-ui.uri`                                                                                        | Existing links, CLI and installer integration                                                                             |
| Resource namespaces / IDs              | `@seelen/*`, `@system/*`, `.slu` file extension                                                        | Bundled resources, themes, plugins and user files                                                                         |
| Window classes / compatibility symbols | `SeelenBackgroundWindow`, etc.                                                                         | Native window/message contracts                                                                                           |

Because these identifiers are shared, Aevora should not be installed or run side by side with Seelen UI or another
derivative. Uninstalling with "delete application data" can remove shared configuration; back up user data first.

## 4. Brand Assets & Screenshots

- Aevora logo/icons live in `src/static/icons/app/`, `src/static/icons/setup/` and `src/ui/react/settings/public/`.
- README screenshots under `docs/assets/` are real captures of the Aevora UI; the settings screenshot was cropped to
  remove the private desktop wallpaper and personal widgets. No personal wallpapers, desktop icons, user names or local
  paths are included.
- Do not use the Aevora name or logo to imply endorsement by Seelen UI, Seelen Corp. or the upstream authors.

## 5. Known Gaps / Not Yet Done

1. **Shared data & uninstall behavior**: Aevora still uses the upstream application identifier and data directories.
   Uninstall-time data deletion can affect an existing Seelen UI installation. A future independent-ID migration must
   copy data without deleting old profiles and be verified separately.
2. **Historical data in Git history**: Older commits still contain the upstream public self-signed development
   certificate (`.cert/`, password `Seelen`, not a real secret), personal local paths and legacy widget archives. They
   were removed from the current tree; rewriting history requires explicit maintainer approval and was not performed.
3. **Binary release compliance bundle**: The installer includes the project license/notices and `qrc2lrc` license, but
   an automatically generated complete transitive Rust/Node license-text bundle (e.g. `cargo-about` + `license-checker`)
   has not been added yet. See `THIRD_PARTY_NOTICES.md` for the current summary and limitations.
4. **Signing & distribution**: Public installers are unsigned and do not use the upstream certificate. MSIX/Store
   packaging and upstream auto-update workflows are not supported by Aevora.
5. **Third-party `qrc2lrc.exe` source**: The binary and its MIT license text are bundled; the corresponding upstream
   source repository was not vendored in this repository. Confirm the source availability before redistributing in a
   context that requires it.
6. **Translations**: Brand replacements in non-English catalogs were inherited from the upstream-based fork and are not
   fully human-reviewed. English and Simplified Chinese are the primary maintained languages.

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
| `qrc2lrc` QRC decoder (`src/background/system_modules/media_players/qrc.rs`) | Copyright © 2026 jkbhuan                             | MIT; Rust port of `qrc2lrc` v1.0.0; license text in [`src/static/fliex/qrc2lrc-LICENSE`](../src/static/fliex/qrc2lrc-LICENSE); external binary excluded from new builds                                                |
| Other bundled themes, widgets, icons and upstream screenshots/history       | Upstream Seelen UI contributors                      | AGPL-3.0-or-later (upstream documentation images were removed from the current tree)                                                                                         |
| Rust crates, Node packages, Tauri, WebView2                                 | Respective authors                                   | See [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)                                                                                                                    |

The npm widget library retains AGPL-3.0-only. See [the per-package evidence](../THIRD_PARTY_NOTICES.md).

### Distribution Obligations (AGPL-3.0-or-later)

When distributing binaries or an installer, provide or clearly offer the corresponding source code (including Aevora
modifications and build materials), retain `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md`, preserve upstream
attribution, and include third-party license texts required by the bundled components. The Aevora installer copies
`LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` into the installation directory; `qrc2lrc-LICENSE` is part of the
bundled static resources. This section is a project summary, not legal advice.

## 3. User-Visible Branding vs Compatibility Identifiers

User-visible branding is **Aevora** (product name, window titles, settings center, tray labels, installer display name,
log file names, `productName` in `src/tauri.conf.json`, `name` in `package.json`, etc.).

[ADR 001](roadmap.md) records compatibility decisions. Windows runtime identities are independent.

| Surface | Value |
| --- | --- |
| Bundle, roaming, local, temporary, uninstall key suffix | com.novafliex.aevora |
| Process images | aevora.exe, aevora-cli.exe, aevora-service.exe, aevora_hook.dll |
| Supervisor | \Aevora\Aevora Service |
| URI | aevora://settings |
| Local session pipes | aevora-{session}, aevora-service-{session} |
| Single instance | Local\Aevora-Instance-{session}, Local\Aevora-Service-Instance-{session} |
| Serialized resources, command/event types and build packages | @seelen/*, @seelen-ui/lib, SeelenCommand, SeelenEvent, existing Cargo package names |

## 4. Brand Assets & Screenshots

- Aevora logo/icons live in `src/static/icons/app/`, `src/static/icons/setup/` and `src/ui/react/settings/public/`.
- README screenshots under `docs/assets/` are real captures of the Aevora UI; the settings screenshot was cropped to
  remove the private desktop wallpaper and personal widgets. No personal wallpapers, desktop icons, user names or local
  paths are included.
- Do not use the Aevora name or logo to imply endorsement by Seelen UI, Seelen Corp. or the upstream authors.

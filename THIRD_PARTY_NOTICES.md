# Aevora — Third-Party Notices / 第三方组件与许可声明

- Applies to: **Aevora**, an independently maintained derivative of Seelen UI 2.8.13
- Maintainer: **Fliex** ([@novafliex](https://github.com/novafliex))
- Project license: **AGPL-3.0-or-later** (full text in [`LICENSE`](LICENSE))
- Attribution summary: [`NOTICE`](NOTICE) and [`docs/aevora-brand.md`](docs/aevora-brand.md)

> This file is a summary, not legal advice, and not a complete license-text bundle. The authoritative texts are the
> license files shipped with each dependency and the upstream projects. Before redistributing binaries, generate and
> include complete third-party license texts for the bundled dependency versions (see "Before a binary release" below).

## 1. Aevora and Upstream Seelen UI

| Component                                                                   | Copyright / attribution                                                                        | License               | Notes                                                                                                                                          |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Seelen UI 2.8.13 (upstream baseline)                                        | Copyright © 2024 eythaann and Seelen UI contributors — <https://github.com/eythaann/Seelen-UI> | **AGPL-3.0-or-later** | Root `LICENSE` is the original upstream AGPL-3.0 text and is kept unchanged. Upstream Git history is preserved.                                |
| Aevora modifications and additions                                          | Copyright © 2026 Fliex                                                                         | **AGPL-3.0-or-later** | Redesigned settings center, desktop widgets, visual desktop editing, glass opacity, Dock/media fixes, local-only build mode and documentation. |
| @seelen-ui/lib (libs/core) | Upstream contributors and Fliex | AGPL-3.0-only | Upstream npm manifest at f3b80ed. |
| Aevora artwork (logo, app/installer icons, installer banner, settings logo) | Aevora project (Fliex)                                                                         | AGPL-3.0-or-later     | Original artwork; no upstream Seelen UI logo graphics are included. No font files are redistributed.                                           |
| Developer guides under `documentation/`                                     | Adapted from upstream Seelen UI documentation; Aevora edits © 2026 Fliex                       | AGPL-3.0-or-later     | Technical resource/widget/theme/plugin/design guides, updated for Aevora naming and links.                                                     |

The upstream root package and src/Cargo.toml declare AGPL-3.0-or-later at f3b80ed.
Other Rust workspace manifests had no independent SPDX grant and now refer to the
original LICENSE text without expanding rights. The npm library declaration takes
precedence for that package. Check the combined distribution under version 3 before
publication. See [AGPL section 14](https://www.gnu.org/licenses/agpl-3.0.en.html#section14).

## 2. QRC lyric decoder and historical binary

The native QQ Music QRC decoder in `src/background/system_modules/media_players/qrc.rs` is a Rust port of the
`qrc` and `lrc` packages from `github.com/jkbhuan/qrc2lrc` v1.0.0 (Copyright © 2026 jkbhuan, MIT). Its original
copyright and MIT notice remain in `src/static/fliex/qrc2lrc-LICENSE`; QRC cache lyrics are decoded in-process
without executing external binaries.

The former helper `qrc2lrc.exe` (SHA-256
1c9ba7ff3e601f62c34ea2de937f3c457e56194f20b64ca719f2e68484e368c5) reports the same Go module via build metadata.
Embedded metadata alone does not authenticate the executable, so distribution of that binary remains excluded from
new builds. Local plain LRC and encrypted QRC cache lyrics are both supported by the native decoder.

## 3. Runtime and Build Stack

| Component                       | Provider / version                                                                                           | License / nature                       | Distribution note                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tauri 2                         | `tauri` 2.12.0, `tauri-build` 2.7.0, dialog plugin — <https://github.com/tauri-apps/tauri>   | Apache-2.0 OR MIT                      | Statically linked into Rust binaries. The upstream updater plugin has been removed. |
| `tao` (patched fork)            | <https://github.com/eythaann/tao>, branch `dev`, locked in `Cargo.lock`                                      | Apache-2.0 OR MIT (see crate metadata) | Selected via `[patch.crates-io]` in `Cargo.toml`.                                                                                                          |
| `win-hotkeys`                   | <https://github.com/Seelen-Inc/windows-keyboard-hook.git>, locked in `Cargo.lock`                            | MIT (per upstream project)             | Direct Git dependency.                                                                                                                                     |
| Microsoft Edge WebView2 Runtime | Microsoft                                                                                                    | Microsoft proprietary license          | Not redistributed in this repository; required on the target system.                                                                                       |
| Windows API crates              | `windows` 0.62.2, `windows-core`, `windows-collections`, `windows-future`, `webview2-com` and related crates | MIT OR Apache-2.0                      | Statically linked.                                                                                                                                         |
| Rust toolchain                  | `nightly-2026-05-22` (Rust 1.97)                                                                             | MIT OR Apache-2.0                      | Build tool only; not distributed with Aevora.                                                                                                              |
| Node.js / npm                   | Node.js 24, npm                                                                                              | Node.js MIT; npm Artistic-2.0          | Build tools only; not distributed with Aevora.                                                                                                             |
| MSVC Build Tools / Windows SDK  | Microsoft                                                                                                    | Microsoft license                      | Build tools only.                                                                                                                                          |
| NSIS                            | Used by Tauri bundler                                                                                        | zlib/libpng-style license              | Build tool only.                                                                                                                                           |

## 4. Rust Dependencies (`Cargo.lock`)

Locked dependency inventory (verified from `Cargo.lock` in this repository):

- **787** `[[package]]` entries, **696** unique crate names.
- Registry sources: 777; Git sources: 3 entries from 2 repositories (`eythaann/tao`,
  `Seelen-Inc/windows-keyboard-hook`); workspace members: 7 (`seelen-ui`, `seelen-core`, `slu-ipc`, `slu-utils`,
  `slu-macros`, `positioning`, `sluhk`).
- Common registry licenses include `MIT OR Apache-2.0`, `MIT`, `Apache-2.0 OR MIT`, `Apache-2.0`, `Unicode-3.0`,
  `BSD-3-Clause`, `MPL-2.0`, `Zlib`, `BSL-1.0`, `CDLA-Permissive-2.0`, `Unlicense`, `0BSD`, `ISC` and `CC0-1.0`. License
  expressions vary by crate and some crates offer a choice of licenses.
- Direct dependencies include Tauri, Windows bindings, `tokio`, `serde`, `sysinfo`, `reqwest`, `salvo`, `rusqlite`
  (bundled SQLite, public domain), `image`, `webp`, `discord-rich-presence`, `win-screenshot`, `wmi` and `open` — see
  `src/Cargo.toml` and `Cargo.lock` for the authoritative list.

The repository does not vendor complete license texts for all transitive crates. Full license files are available in the
corresponding crates.io / Git checkouts at the locked versions. **The transitive license field audit is not complete**;
do not treat this summary as a full legal clearance.

## 5. Node.js Dependencies (`package.json` / `package-lock.json`)

`node_modules/` is not committed and is not included in the installer. It is used for building, type-checking, testing
and bundling the frontend. `package-lock.json` contains 540 package entries (including nested/duplicate packages and the
workspace link); two entries have no `license` metadata in the lockfile (`node_modules/format`, and the workspace
symlink entry `node_modules/@seelen-ui/lib`), while the workspace package retains AGPL-3.0-only.
The remaining entries are predominantly:

|  Count | Declared license in lockfile                                                                                  |
| -----: | ------------------------------------------------------------------------------------------------------------- |
|    479 | MIT                                                                                                           |
|     21 | ISC                                                                                                           |
|     13 | Apache-2.0 OR MIT                                                                                             |
|     12 | MPL-2.0                                                                                                       |
|      6 | Apache-2.0                                                                                                    |
|      2 | BSD-3-Clause                                                                                                  |
| 1 each | `AGPL-3.0-only` (workspace package), `MIT OR Apache-2.0`, `Python-2.0`, `(MPL-2.0 OR Apache-2.0)`, `0BSD` |

Runtime code from some packages is bundled into the built frontend (`dist/`), including Preact/React compat, React
Router, `@preact/signals`, Ant Design, `@dnd-kit/*`, `dompurify` (MPL-2.0 OR Apache-2.0), `framer-motion`, `i18next`,
`react-i18next`, `flexsearch`, `qrcode`, Svelte runtime and icons from `react-icons` (individual icon sets carry their
own licenses such as MIT / CC BY 4.0). Preserve the applicable notices when redistributing embedded frontend bundles.

## 6. Historical / Non-Distributed Material

- The upstream public self-signed development certificate that was historically tracked under `.cert/` was removed from
  the current tree and is not used for signing Aevora. It remains in old Git history (its password was public in
  upstream documentation and is not a production secret). It must never be imported as a trusted root for Aevora
  releases.
- Personal wallpapers, user configuration, logs, clipboard data and local widget archives are not part of the repository
  or installer. Legacy personal `fliex/desktop-widgets` archives and local-path widget sources were removed from the
  current tree (see Git history if forensic provenance is required).
- Old upstream documentation screenshots were removed from the current tree; project screenshots under `docs/assets/`
  are original Aevora captures.

## 7. Before a Binary Release

Recommended checks before publishing a new installer/binary:

1. Generate a complete third-party license bundle for the locked Rust crates (e.g. `cargo-about` / `cargo-deny`) and the
   bundled frontend packages, and include it with the installer or on the release page.
2. Verify `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` and `static/fliex/qrc2lrc-LICENSE` are installed alongside the
   binaries (the NSIS hook copies the first three; `static/fliex/` contains the last).
3. Provide a source archive or clear source link for the corresponding Aevora version (AGPL-3.0-or-later obligation).
4. Do not bundle private certificates, developer credentials, user configs, personal wallpapers or machine-specific
   paths.

## 8. Full License Texts and Corrections

- Project/upstream license: [`LICENSE`](LICENSE) (AGPL-3.0-or-later).
- Upstream Seelen UI: <https://github.com/eythaann/Seelen-UI>.
- `qrc2lrc` native QRC decoder port (and former `qrc2lrc.exe` notice): [`src/static/fliex/qrc2lrc-LICENSE`](src/static/fliex/qrc2lrc-LICENSE).
- Rust crates: crate sources at the versions locked in `Cargo.lock` (crates.io or upstream Git repositories).
- Node packages: `node_modules/<package>/LICENSE*` and `package.json` license fields at the versions in
  `package-lock.json`.

If you find an omission or inaccurate statement, please open an issue or pull request with the correction.

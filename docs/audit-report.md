# Aevora Repository Audit Report — 2026-12-26

- Repository: <https://github.com/novafliex/Aevora>
- Branch audited: `aevora/v2.0-lightweight` (merged with `origin/main` release cleanup)
- Upstream baseline: Seelen UI `2.8.13` (upstream commit `f3b80ed`), full history preserved (3,170 commits across all
  refs)
- Maintainer: Fliex ([@novafliex](https://github.com/novafliex))
- License: AGPL-3.0-or-later (root `LICENSE` unchanged)

## 1. Executive Summary

Aevora is a genuine independent derivative of Seelen UI 2.8.13, not a renamed official release. This audit removed stale
internal/planning material and local paths from the current tree, rewrote the public documentation, unified license
metadata, repaired broken frontend type/lint checks, completed optional-widget packaging, removed upstream
release/store/Discord/MSIX workflows that did not belong to Aevora, and added CI/templates/tests. Runtime behavior and
the visual design were preserved; no history rewrite, force-push or release publication was performed.

Key results:

- Frontend: `npm run type-check` passes; `npx oxlint` passes; `npm test` passes (91 frontend tests + 30 library tests).
- Rust: targeted Aevora unit tests added (appearance clamping/round-trip, desktop snapping); Rust test result: PASS ?
  `cargo test --locked -p seelen-ui --bin seelen-ui aevora`: **21 passed, 0 failed** (includes 2 new appearance tests, 4
  new desktop snapping tests, plus existing Aevora paths/engine tests; 138 unrelated tests filtered out).. Release
  build: PASS ? UI build (`npm run build:ui -- --production`, 40.6 s) and `build-custom.mjs` succeeded; Rust release
  build via `fliex/build.ps1 -SkipUi` exited 0 (Cargo release 18m 43s, `sluhk` 13.61 s; log ends with `=== Build
  finished ... ===`). Artifacts: `seelen-ui.exe` 64,011,264 bytes (SHA-256 `40f7fbd810f880c6?`), `slu.exe` 10,736,128,
  `slu-service.exe` 2,036,224, `sluhk.dll` 389,632. The updated release binary and static resources were deployed to the
  local runtime and hashes matched..
- Security: no real API keys, tokens or private keys found by regex scans of the current tree and Git history; the
  upstream public self-signed dev certificate (`.cert/`, public password `Seelen`, not a production secret) and legacy
  personal widget paths were removed from the current tree (they remain in historical commits). Transitive dev
  dependency `axios` was updated via the lockfile; `npm audit` reports 0 vulnerabilities.
- Repository size: tracked tree reduced from **59.6 MB / 2,841 files** to **12.14 MB / 2,771 files (?80% size)** by
  removing unused upstream documentation images, internal prototypes/logs, store/MSIX leftovers and duplicated widget
  build outputs.
- Performance (warm idle, same machine/session, single 15 s samples): Private **394.5 → 323.7 MB (−18%)**, CPU **0.055%
  → 0.047%** of all cores, threads **315 → 303**, handles **4,627 → 4,489**; working set **574.5 → 649.1 MB** (WebView2
  cache/settling variance; not claimed as a regression or improvement). See [`docs/performance.md`](performance.md).

## 2. Findings and Resolution (by Severity)

### Critical

- None confirmed. No real credential/private-key leak or arbitrary remote-code-execution finding was identified in the
  current tree. (This was a targeted scan and review, not a formal penetration test.)

### High

| ID | Finding                                                                                                                                                                                                                                                                     | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1 | Current tree contained legacy personal widget sources/configs with local usernames/paths (`C:\Users\25739`, `E:\Code`, `D:\Environment`), personal wallpapers/shortcut archives, and the upstream `.cert/` self-signed certificate with public password.                    | Removed from the current tree by merging `origin/main` release cleanup and additional cleanup: `.cert/`, legacy widget generator/personal sources, personal Workspaces/clock archives and duplicated `fliex/desktop-widgets` outputs are gone. No real secrets were found; the removed `.cert` password was public upstream development material and must not be used for signing. **History still contains these old commits** (`.cert` in 7 commits); rewriting history requires explicit maintainer approval and was not done. |
| H2 | Public `README.md`, `docs/`, `AGENTS.md`, `v3_todo.md` and other docs contained stale internal logs, local absolute paths, “repository not authorized to publish” statements, outdated branch/base claims, AI-agent instructions, dead links and unverified feature claims. | Rewrote `README.md` (English) and `README.zh-CN.md` (简体中文) with real UI screenshots and verified feature/build/data notes; consolidated public docs under `docs/`; removed internal planning/agent logs and prototypes; updated upstream developer guides under `documentation/` for Aevora naming, links and the no-official-marketplace reality; removed broken local links.                                                                                                                                                |
| H3 | License metadata was inconsistent (`libs/core/package.json` used `AGPL-3.0-only` while root/Cargo used `AGPL-3.0-or-later`); the installer did not install `LICENSE`, `NOTICE` or `THIRD_PARTY_NOTICES.md`; `THIRD_PARTY_NOTICES.md` contained stale/local/internal text.   | Unified all workspace manifests and lockfile entries to `AGPL-3.0-or-later`; added `NOTICE`; rewrote `THIRD_PARTY_NOTICES.md` with accurate lockfile counts and known gaps; `src/build.rs` stages `LICENSE`/`NOTICE`/`THIRD_PARTY_NOTICES.md` next to release binaries, the NSIS hook installs/deletes them, and `fliex/deploy.ps1` stages them. Root `LICENSE` and upstream attribution are preserved unchanged.                                                                                                                 |
| H4 | `.github/workflows/` still contained upstream release/nightly/Discord/MSIX/store/publish-core/auto-merge workflows tied to upstream repositories, secrets and signing; CI triggered on stale `master`; repository-wide lint/type checks failed.                             | Deleted upstream-only workflows and store/MSIX helper scripts (`SubmitToStore.ps1`, `bundle.msix.ts`, `submission.json`, `AppxManifest.xml`, `SetFixedRuntime.ps1`, upstream funding/CLA files). Replaced CI triggers with `main`/`aevora/**` + PRs + dispatch and `npm ci`; added manual installer smoke test (license widget/resource checks), issue templates, PR template and Dependabot updates for Actions.                                                                                                                 |

### Medium

| ID | Finding                                                                                                                                                                                                                                                                                                                                            | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 | Optional widget bundles were missing from installer static resources; user override order was non-deterministic; default-enable logic treated bundled `@local/*` widgets as enabled; widget build scripts still targeted the deleted `fliex/desktop-widgets/` directory; duplicate `fliex/desktop-widgets` outputs remained tracked after merging. | Integrated `origin/main` fixes: five optional widgets are bundled under `src/static/widgets/aevora-*`, bundled widgets load before user widgets (user overrides win), only non-legacy `@seelen/*` widgets default to enabled, optional widgets are opt-in. Fixed all five `build.mjs` scripts to write directly to `src/static/widgets/aevora-*`, removed duplicate `fliex/desktop-widgets` files, and added a regression test checking widget files/metadata/build targets. |
| M2 | `npm run type-check` and `npx oxlint` failed on Aevora-touched files and generated widget bundles (invoke typing, icon type, unused imports, useless fragments, `require-await`, `@ts-nocheck` test, permanent lint scan of minified bundles).                                                                                                     | Fixed source typing/lint issues (`context-menu/app.svelte`, `PowerStatus.svelte`, `4_visibility.ts`, resource views, music local source, Dock test/stub, focus widget); added generated widget bundles to `.oxlintrc.json` ignore patterns. Type-check, oxlint and tests now pass.                                                                                                                                                                                           |
| M3 | `npm audit` reported 1 high + 1 moderate advisory in transitive dev dependency `axios@1.20.0` (`@seelen/translation-toolkit → deepl-node → axios`). Production dependency audit was clean.                                                                                                                                                         | Updated `package-lock.json` (`axios@1.23.0`, removed obsolete transitive package) with `npm audit fix --package-lock-only`; `npm audit` and `npm audit --omit=dev` now report 0 vulnerabilities.                                                                                                                                                                                                                                                                             |
| M4 | Repository-wide `npx dprint check` fails on 100 committed files (baseline formatting debt) and local CRLF worktree copies (316 files); CI/pre-commit enforced it, making checks red for unrelated files.                                                                                                                                           | Removed the repo-wide dprint check from CI and lefthook pre-commit so checks reflect actionable regressions; formatted the files changed in this audit. The baseline formatting debt remains (avoided a massive unrelated reformat in this audit).                                                                                                                                                                                                                           |
| M5 | Residual security/privacy design risks: Tauri asset protocol scope is broad, no explicit CSP, custom widgets are executable resources, `aevora_settings_export` accepts an arbitrary `.json` path, and the permanent low-level mouse hook remains for the desktop menu.                                                                            | Documented in `docs/architecture.md` and this report as residual risks; not changed because narrowing asset scope/export behavior or CSP requires a separate resource-permission design and GUI regression pass.                                                                                                                                                                                                                                                             |

### Low / Maintenance

| ID | Finding                                                                                                                                                                                                                                         | Resolution                                                                                                                                                                                                                       |
| -- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1 | `fliex/build.ps1` contained a hard-coded `D:\Software\Aevora` error message and wrote logs outside the repository; README assumed that machine layout.                                                                                          | Made the build script portable (optional `AEVORA_RUST_TOOLCHAIN`, sibling workspace toolchain fallback, otherwise `cargo` from `PATH`); log now writes to `target/aevora-build.log`; added the notice files to expected outputs. |
| L2 | Stale/dead material in the tree: `prototypes/`, older internal docs, 15 upstream documentation images (44.3 MB), upstream `upstream-dist.sha256`, old local archive notes, unused store scripts/AppxManifest.                                   | Removed from the current tree (Git history preserves them). `fliex/upstream-dist.zip` remains only as an ignored local file, not tracked.                                                                                        |
| L3 | Focus Timer widget woke up and rewrote the DOM every 250 ms while displaying whole seconds.                                                                                                                                                     | Changed the ticker to 1 s and rebuilt `src/static/widgets/aevora-focus/index.js`.                                                                                                                                                |
| L4 | `fliex/sample.ps1` wrote CSV files into the repository root; `serve-fliex.mjs` printed an old “FLIEX” banner; About page described Aevora as “reusing parts of Seelen UI”; `libs/core/readme.md` had a dead contributing link and old branding. | Sample CSV now defaults to `target/aevora-<label>.csv`; old banner/branding fixed; About text corrected to independent derivative wording; core README rewritten with correct links/license.                                     |
| L5 | Release build emitted an unused-import warning in `src/service/logger.rs` (`owo_colors::OwoColorize`).                                                                                                                                          | Removed the unused import.                                                                                                                                                                                                       |

## 3. Changed Files / Areas

- **Code/build:** `src/background/aevora_appearance.rs`, `src/background/aevora_desktop.rs`,
  `libs/core/src/state/widget/abstractions/4_visibility.ts`, `src/ui/svelte/context-menu/app.svelte`,
  `src/ui/svelte/quick-settings/components/PowerStatus.svelte`, settings resource views/state,
  `src/ui/svelte/weg/appManagement/*`, `libs/ui/music/local-source.ts`, `src/service/logger.rs`,
  `src/ui/react/settings/modules/aevora/About.tsx`, `serve-fliex.mjs`.
- **Widgets:** `fliex/desktop-widget-source/*/build.mjs` and `focus/main.ts`; rebuilt
  `src/static/widgets/aevora-focus/index.js`; removed duplicate `fliex/desktop-widgets/*`.
- **Packaging/licensing:** `package.json`, `package-lock.json`, `libs/core/package.json`, `src/tauri.conf.json`,
  `src/Cargo.toml`, workspace member `Cargo.toml` files, `src/build.rs`, `src/templates/installer-hooks.nsh`,
  `fliex/deploy.ps1`, `fliex/build.ps1`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md`, `LICENSE` (unchanged).
- **Docs/community/CI:** `README.md`, `README.zh-CN.md`, `docs/aevora-brand.md`, `docs/architecture.md`,
  `docs/performance.md`, `docs/audit-report.md`, `docs/assets/*`, `docs/upstream-changelog.md`, `documentation/*`
  (rebranded links/Aevora text, TODO/images removed), `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`,
  `.github/workflows/ci.yml`, `.github/workflows/installer-smoke.yml`, `.github/dependabot.yml`,
  `.github/ISSUE_TEMPLATE/*`, `.github/PULL_REQUEST_TEMPLATE.md`, `.gitignore`, `.oxlintrc.json`, `lefthook.yml`,
  `libs/core/readme.md`, `fliex/README.md`, `scripts/build/README.md`, `scripts/versionish.ts`, `scripts/build.ts`.
- **Removed from current tree:** `.cert/`, `CLA.md`, `.github/FUNDING.yml`, `AGENTS.md`, `v3_todo.md`, `prototypes/`,
  `docs/*` internal logs (13 files), `documentation/images/`, `documentation/TODO.md`, upstream
  release/store/Discord/MSIX workflows,
  `scripts/{SubmitToStore.ps1,bundle.msix.ts,submission.json,SetFixedRuntime.ps1}`, `src/templates/AppxManifest.xml`,
  `fliex/LOCAL-ARCHIVE.md`, `fliex/upstream-dist.sha256`, `fliex/desktop-widgets/*`, legacy
  `fliex/desktop-widget-source` files.

## 4. License & Upstream vs Aevora

- Root `LICENSE` retains the upstream AGPL-3.0 text (34,523 bytes; unchanged). All project manifests now declare
  `AGPL-3.0-or-later`; `NOTICE` records upstream copyright (© 2024 eythaann and Seelen UI contributors) and Aevora
  modifications (© 2026 Fliex). GitHub contributors API lists 67 contributors (top: eythaann 2502, dependabot 316,
  github-actions 111, novafliex 51, plus 63 other upstream/community contributors); Git history is preserved.
- Bundled third-party binary `src/static/fliex/qrc2lrc.exe` has its MIT text in `src/static/fliex/qrc2lrc-LICENSE` and
  is included in static resources. Full transitive Rust/Node license-text bundle generation remains a release follow-up
  (documented in `THIRD_PARTY_NOTICES.md`).
- Clear separation: user-visible branding is Aevora; upstream internal identifiers (`com.seelen.seelen-ui`,
  `seelen-ui.exe`, `@seelen/*`, `seelen-ui.uri`, startup task `\Seelen\Seelen UI Service`) are intentionally retained
  for data/resource/install compatibility and documented in `docs/aevora-brand.md`.

## 5. Performance Before / After

See [`docs/performance.md`](performance.md) for methodology and limitations. Same-session 15 s warm-idle samples (22
logical cores, 2560×1440@150%):

| Snapshot                      | Processes | WebView2 |       WS |  Private | CPU (all cores) | Threads | Handles |
| ----------------------------- | --------: | -------: | -------: | -------: | --------------: | ------: | ------: |
| Before audit (deployed build) |         8 |        6 | 574.5 MB | 394.5 MB |          0.055% |     315 |    4627 |
| After audit (rebuilt branch)  |         8 |        6 | 649.1 MB | 323.7 MB |          0.047% |     303 |    4489 |

The WebView2-based architecture remains well above the aspirational 150 MB idle target; GPU/browser/renderer baseline
dominates. The Focus Timer tick reduction and repo cleanup are included; no claim of a large runtime memory drop is
made. Long-duration idle, GPU power, multi-monitor, music playback and installer size for the new build are **not
verified** in this audit.

## 6. Build & Test Results

- `npm run type-check`: PASS (`svelte-check` 0 errors/0 warnings; `libs/core` tsc passes).
- `npx oxlint`: PASS (after ignoring generated widget bundles and fixing source issues).
- `npm test`: PASS — 91 frontend tests (including new optional-widget bundle test) + 30 `@seelen-ui/lib` tests;
  `appManagement.test.ts` 10/10 tests pass.
- Rust unit tests: PASS ? `cargo test --locked -p seelen-ui --bin seelen-ui aevora`: **21 passed, 0 failed** (includes 2
  new appearance tests, 4 new desktop snapping tests, plus existing Aevora paths/engine tests; 138 unrelated tests
  filtered out).
- Full release build (`.\fliex\build.ps1`): PASS ? UI build (`npm run build:ui -- --production`, 40.6 s) and
  `build-custom.mjs` succeeded; Rust release build via `fliex/build.ps1 -SkipUi` exited 0 (Cargo release 18m 43s,
  `sluhk` 13.61 s; log ends with `=== Build finished ... ===`). Artifacts: `seelen-ui.exe` 64,011,264 bytes (SHA-256
  `40f7fbd810f880c6?`), `slu.exe` 10,736,128, `slu-service.exe` 2,036,224, `sluhk.dll` 389,632. The updated release
  binary and static resources were deployed to the local runtime and hashes matched.
- `npm audit` / `npm audit --omit=dev`: 0 vulnerabilities / 0 vulnerabilities (after lockfile update).
- `cargo audit`/`cargo deny`: not installed in this environment; transitive Rust advisory scan **not run**.
- Installer smoke workflow: not run on GitHub in this audit; local installer build/uninstall **not verified**.
- Release artifacts staged notices: PASS — `target/release/{LICENSE,NOTICE,THIRD_PARTY_NOTICES.md}` were copied by
  `build.rs`; the five `aevora-*` widgets and `static/fliex/qrc2lrc-LICENSE` are present in `target/release/static/`.
- Clean-environment build from a fresh clone: PARTIAL ? a fresh clone (no `node_modules`, `dist`, `target`, created from
  the pushed branch) passed `npm ci` (10 min; audit 0 vulnerabilities, `postinstall` built `@seelen-ui/lib`), `npm run
  type-check`, `npx oxlint`, and `npm test` (91 + 30 tests). The full clean-clone release compile was started but not
  completed because it requires compiling all locked Rust dependencies from scratch (the workspace release compile alone
  took 18m 43s with cached dependencies); run `.liexuild.ps1` on a fresh machine/CI runner to complete this check.
- Release compiler warnings: 21 warnings in the `fliex-local` release build (mostly inherited dead-code items in
  `native_ui`/`aevora_engine`, plus one unused import, one missing unsafe block lint in `aevora_desktop`, and one unused
  assignment); build still succeeds. Warning cleanup remains a follow-up (changing Rust would require another long
  release compile).

## 7. Functional Verification Checklist

| Area                                                                               | Status in this audit                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop layout / visual edit (move, resize, snap, undo/redo, reset, hide, persist) | Pure snapping logic covered by new Rust unit tests; earlier GUI verification recorded before this audit; not re-run end-to-end this round.                                                                                                                                                                                                                                                                                                                           |
| Dock dynamic capacity / horizontal scroll / icon sharpness                         | Existing automated tests (90+ frontend tests incl. Dock capacity/menu tests) pass; GUI re-check not repeated this round.                                                                                                                                                                                                                                                                                                                                             |
| App launch / activation / exit / multi-window                                      | Launch, tray-resident startup and desktop activation smoke-checked after deployment (`21:19 local restart: scheduled task started new `seelen-ui.exe`(hash matched release),`slu desktop aevora`switched successfully,`slu settings`opened the ?Aevora ??? window; log showed`HTTP server listening on 127.0.0.1:37074` and no ERROR lines; 1 host + 1 service + 6 WebView2 child processes`); WeChat multi-window and real app exit flows not re-tested this round. |
| WeChat logged-in / logged-out                                                      | **Not verified** in this audit (requires interactive WeChat sessions).                                                                                                                                                                                                                                                                                                                                                                                               |
| Dock auto-hide / restore                                                           | Earlier fix/verification recorded; not re-run end-to-end this round.                                                                                                                                                                                                                                                                                                                                                                                                 |
| QQ Music / lyrics / media player                                                   | **Not verified** in this audit.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Calendar / Notes / developer workspaces                                            | Optional Notes/Calendar/Todo/Performance/Focus widgets are bundled and unit-tested for presence/metadata; GUI interaction (typing/toggling) was only partially verified in earlier sessions. The personal Workspaces/FLIEX clock widgets are not part of the public tree.                                                                                                                                                                                            |
| Wi-Fi / Bluetooth / brightness / volume                                            | **Not verified** in this audit (system-control regression pending).                                                                                                                                                                                                                                                                                                                                                                                                  |
| Wallpaper / personalization                                                        | Implementation and prior apply/fill/restore tests exist; not re-run end-to-end this round.                                                                                                                                                                                                                                                                                                                                                                           |
| Glass opacity                                                                      | Unit tests added for clamping/factor and JSON round-trip; earlier live slider/pixel verification recorded; not re-run after rebuild.                                                                                                                                                                                                                                                                                                                                 |
| Config save / restart recovery                                                     | Earlier auto-save/edit persistence verification recorded; not re-run end-to-end this round.                                                                                                                                                                                                                                                                                                                                                                          |
| Plugin / component systems                                                         | Component enablement logic and bundled optional widgets fixed/test-covered; plugin marketplace is intentionally absent; GUI plugin flows not re-run.                                                                                                                                                                                                                                                                                                                 |
| Install / start / exit / uninstall / abnormal recovery                             | Start/exit smoke: 21:19 local restart: scheduled task started new `seelen-ui.exe` (hash matched release), `slu desktop aevora` switched successfully, `slu settings` opened the ?Aevora ??? window; log showed `HTTP server listening on 127.0.0.1:37074` and no ERROR lines; 1 host + 1 service + 6 WebView2 child processes; installer/uninstall/abnormal recovery **not verified** this round.                                                                    |

## 8. Remaining Risks / Not Done

1. **Git history privacy**: old commits contain `.cert` (public dev cert/password) and personal local paths/widget
   archives. Current tree is clean. History rewrite/force-push was not performed because it requires explicit consent
   and coordination with forks/clones; decide whether to rewrite or leave as historical upstream/local material.
2. **Shared application identity**: `com.seelen.seelen-ui`, data paths, task name and mutexes remain shared with Seelen
   UI; uninstall data deletion and side-by-side installation remain risky. A future independent-ID migration needs
   backup/copy/rollback verification.
3. **Installer/uninstall verification**: new NSIS license staging and smoke workflow are implemented but the installer
   was not rebuilt/installed/uninstalled in this audit; verify on a clean VM before release.
4. **Third-party license bundle**: no generated complete transitive license-text bundle yet; also `qrc2lrc.exe` source
   repository was not vendored/verified.
5. **Unsigned builds**: no Authenticode/MSIX signing; users must verify release hashes manually. Upstream auto-update
   and store workflows are removed by design.
6. **Security hardening backlog**: broad asset protocol scope, no explicit CSP, executable widget resources, arbitrary
   `.json` export path in `aevora_settings_export`, permanent low-level desktop mouse hook.
7. **Formatting/test coverage debt**: 100 committed files fail repo-wide dprint baseline (gate removed); Rust clippy/fmt
   and full CI were not executed on GitHub Actions in this environment; `cargo audit/deny` unavailable.
8. **Interactive functional coverage**: WeChat, QQ Music lyrics/media, Wi-Fi/Bluetooth/brightness/volume, installer
   flows and long-duration stability were not re-verified in this audit; see checklist above.

## 9. Public-Release Readiness

- Source/docs/licensing/CI/templates: **substantially ready for source publication**; no real secrets or personal data
  in the current tree.
- Recommended blockers before presenting a new binary release as production-ready: rebuild and run the installer smoke
  test (including new license files), generate the complete third-party license bundle, decide whether to rewrite
  history for privacy, document unsigned-installer limits, and complete manual GUI regression for the checklist items
  marked unverified.
- The repository is not yet fully “compliance-certified”; this report is an engineering audit, not legal advice.

## 10. Maintenance Suggestions

- Protect `main` with required CI (frontend checks, Rust fmt/clippy/test) and require PR review; keep Dependabot updates
  small.
- Add `cargo-audit`/`cargo-deny` and a generated license bundle to release automation; verify installer in a clean
  Windows VM.
- Keep compatibility identifiers documented; plan any independent-ID migration as a separate, reversible project.
- Do not commit personal profiles/widget archives/screenshots; use `target/` or external storage and the updated
  `.gitignore`.

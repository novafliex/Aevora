# Contributing to Aevora

Thank you for your interest in Aevora. Aevora is an independently maintained derivative of
[Seelen UI](https://github.com/eythaann/Seelen-UI), licensed under **AGPL-3.0-or-later**. Contributions are welcome
through GitHub issues and pull requests.

By submitting a contribution you confirm that you have the right to submit it and agree that it is licensed under the
same **AGPL-3.0-or-later** terms as the project. There is no separate Contributor License Agreement; the historical
upstream CLA in older commits is not part of Aevora's contribution terms.

## Ground Rules

- Keep upstream copyright, `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` and attribution intact. Do not relicense
  upstream code or third-party assets.
- Never commit personal data: local absolute paths, usernames, API keys, tokens, passwords, private certificates, logs,
  personal wallpapers/screenshots, or copies of `%APPDATA%` / `%LOCALAPPDATA%` profiles.
- Do not add upstream telemetry, cloud sync, account login, Discord RPC, official auto-update calls or official store
  downloads to the local build. Code paths that exist for upstream compatibility must stay gated behind `#[cfg(feature =
  "fliex-local")]` or an equivalent runtime check.
- Keep the compatibility identifiers listed in [`docs/aevora-brand.md`](docs/aevora-brand.md) unless a migration plan is
  included. Breaking serialized formats/commands/events is not acceptable without a compatible fallback.
- Only edit English (`en.yml`) translation files manually. Do not hand-edit non-English translation YAML; translation
  updates are generated separately. For Aevora-specific UI panels, local zh/en label helpers are preferred.
- Do not commit `node_modules/`, `target/`, `dist/`, logs, installers, build caches or machine-specific defaults.

## Development Setup

Requirements for a full Windows build:

- Windows 10/11 x64 with Microsoft Edge WebView2 Runtime
- Node.js 24 (with npm)
- Rust `nightly-2026-05-22` (selected automatically by `rust-toolchain.toml`)
- Visual Studio Build Tools with the MSVC C++ toolchain and Windows SDK

Initial setup:

```powershell
npm ci
```

`npm ci` runs `lefthook install` and builds the shared `@seelen-ui/lib` workspace package.

Common checks:

```powershell
npm run type-check
npm test
npx oxlint
cargo check --locked
cargo test --locked
```

Automated tests must not require an interactive desktop, real windows or Windows shell hooks. Test pure logic instead;
list GUI-dependent checks in the pull request description.

## Building

```powershell
# Frontend only
npm run build:ui -- --production
node build-custom.mjs

# Full release build: UI, custom bundles, Rust binaries and sluhk
.\fliex\build.ps1

# Reuse an existing dist/ and rebuild only Rust
.\fliex\build.ps1 -SkipUi
```

Artifacts are written to `target/release/`. The build log defaults to `target/aevora-build.log`. See
[`fliex/README.md`](fliex/README.md) for maintainer scripts and deployment notes.

Optional desktop widgets live in `fliex/desktop-widget-source/` and are built into `src/static/widgets/aevora-*`:

```powershell
node fliex/desktop-widget-source/notes/build.mjs
node fliex/desktop-widget-source/calendar/build.mjs
node fliex/desktop-widget-source/todo/build.mjs
node fliex/desktop-widget-source/performance/build.mjs
node fliex/desktop-widget-source/focus/build.mjs
```

## Repository Layout

- `src/background/` — Rust/Tauri backend and Aevora modules (`aevora_*.rs`)
- `src/ui/` — React settings center and Svelte widgets/panels
- `src/static/` — bundled resources, themes, widgets and icons
- `libs/` — shared Rust/TypeScript libraries
- `fliex/` — optional widget sources and maintainer build/deploy scripts
- `documentation/` — developer guides for resources, themes, widgets and plugins
- `docs/` — project architecture, branding/licensing, performance and audit notes

## Pull Requests

1. Fork the repository and create a focused branch.
2. Keep commits scoped by responsibility and use Conventional Commits with a scope, for example `fix(dock): ...` or
   `docs(readme): ...`.
3. Add or update automated tests for behavior changes.
4. Run the relevant checks above and describe what was verified. If UI changed, include safe screenshots that do not
   expose personal desktop content. Mark anything not verified explicitly.
5. Ensure generated/bundled files (for example `src/static/widgets/aevora-*`) are rebuilt from their sources.
6. Submit the pull request using the repository template.

## Security Reports

Do not open public issues for vulnerabilities. Follow [`SECURITY.md`](SECURITY.md).

## Community

Participation is governed by [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). For questions about compatibility with Seelen
UI resources, see [`docs/architecture.md`](docs/architecture.md) and the guides under
[`documentation/`](documentation/).

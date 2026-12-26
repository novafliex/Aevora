# Changelog

All notable changes to Aevora are documented here. Aevora is an independently maintained derivative of Seelen UI 2.8.13;
the upstream release history is preserved in [`docs/upstream-changelog.md`](docs/upstream-changelog.md).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses semantic versioning
with an Aevora pre-release suffix.

## [Unreleased]

### Fixed

- Restored frontend type checks after the Svelte/TypeScript updates (`invoke` return type inference and icon typing).
- Fixed optional widget build scripts to write directly to `src/static/widgets/aevora-*`, matching bundled resources.
- Added regression tests for Aevora appearance clamping, desktop snapping and bundled optional widgets.
- Installer now ships `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` and omits debug symbols unless explicitly
  requested at compile time.

### Changed

- Bumped the transitive dev dependency `axios` via the lockfile (`npm audit` now reports 0 vulnerabilities).
- Made `fliex/build.ps1` portable (optional `AEVORA_RUST_TOOLCHAIN`, log under `target/`, low priority now opt-in via
  `-LowPriority`).
- Reworked repository documentation: separate English and Simplified Chinese READMEs with real UI screenshots, accurate
  feature/build/data notes, and consolidated project docs. Removed internal planning logs, agent-only instructions,
  stale prototype files and unused upstream screenshots.
- Replaced upstream release/store/Discord/MSIX workflows with Aevora CI and a manual installer smoke-test workflow;
  added issue and pull-request templates, security policy and contribution guidelines.
- Cleaned repository metadata: unified license declarations to `AGPL-3.0-or-later`, pointed package/crate metadata at
  the Aevora repository, removed upstream funding/CLA/store leftovers and documented compatibility identifiers.
- Removed the upstream developer certificate, legacy local-widget archives and unrelated generated files from the
  current tree; historical commits are preserved as-is.

## [2.8.13-aevora.2] - 2026-12-26

### Added

- Optional Notes, Calendar, Todo, Performance Monitor and Focus Timer desktop widgets, bundled in the installer and
  disabled until enabled in **Settings → Components**.
- Deterministic widget loading: user widgets override bundled widgets with the same ID; only `@seelen/*` widgets are
  enabled by default.
- Installer smoke-test workflow for silent install, resource checks, startup task verification and uninstall.

### Changed

- Excluded the debug symbol file from the default Windows installer payload.
- Updated the release README and removed legacy personal widget sources and upstream development certificates from the
  tracked tree.

## [2.8.13-aevora.1] - 2026-12-26

### Added

- Redesigned Aevora settings center with Desktop, Components, Dock, Appearance, Interaction, System, Plugin Manager and
  Experimental pages.
- Glass opacity setting (`aevora-appearance.json`, 40–100%), applied live to Aevora cards.
- Native desktop right-click menu and visual desktop edit mode (move, resize, grid/edge snap, undo/redo, reset, hide,
  persisted layout overrides).
- Native Windows wallpaper picker with fill mode and backup/restore.

### Fixed

- Dock auto-hide recovery and hover state handling around overlapping windows.
- Desktop widget z-order below normal windows and widget layout stability.

## [2.8.13] — Seelen UI upstream baseline

Aevora is based on Seelen UI 2.8.13 (upstream commit `f3b80ed`). See
[`docs/upstream-changelog.md`](docs/upstream-changelog.md) for the full upstream history; upstream copyright and
AGPL-3.0-or-later license remain in effect.

# Changelog

All notable changes to Aevora are documented here. Aevora is an independently maintained derivative of Seelen UI 2.8.13;
the upstream release history is preserved in [`docs/upstream-changelog.md`](docs/upstream-changelog.md).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses semantic versioning.

## [1.0.2] - 2027-01-01

### Added

- Installer smoke test now performs a real in-place upgrade from the published `v1.0.0` release, including the
  residue left when the old uninstaller cleared its registration, same-version repair, registered-path protection,
  staging rollback, interrupted-update recovery and cleanup, while preserving both legacy and current user profiles.

### Changed

- Media players now keep a stable per-instance key derived from the native Windows session object: reordering
  sessions preserves their keys, and exited or replaced sessions never reuse an old key.
- Player synchronization publishes only actual snapshot changes, refreshes capabilities from the real timeline,
  playback state and controls, and removes missing sessions immediately instead of keeping grace-period entries.
- Manual media source selection records the exact session instance, so the pinned tab/session survives reordering
  and pause; settings and media popup selectors list sessions individually.
- Playback clock, lyric cache and async lyric work keys include the session instance, preventing identical metadata
  in two sessions from sharing clock state or accepting stale responses; async QQ desktop lyrics re-check the
  current session and instance count before UI Automation steps and stop when the target changes.
- Browser Dock previews no longer map an ambiguous shared app id to the first media session.

### Fixed

- Windows installer upgrades and same-version repairs now replace confirmed Aevora-owned files in place instead of
  invoking the legacy uninstaller. An old uninstaller that cleared the registration while leaving `static` and
  `uninstall.exe` behind is recognized as Aevora residue instead of being rejected as a non-empty folder; unknown
  files and Seelen UI folders remain protected. Previous files are staged and restored if staging or service
  registration fails, interrupted updates recover on the next run, and user profiles, wallpapers, Dock, widgets and
  workspaces are never reset by the installer.
- Dock hidden-window restoration now waits for the window to be actually visible and unminimized and confirms that
  the requested foreground activation succeeded before reporting success; foreground activation itself verifies the
  real foreground window with alternate attach/alt-tap retries, and front-end activation failures are reconciled with
  the native resolver instead of being counted as success or cold-launching shell-backed apps twice. Automated
  regression tests pass; the 20-round real-desktop acceptance on the rebuilt installer has not been completed yet
  and is tracked separately from these unit tests.
- Desktop editing now enumerates widget windows from cached native handles instead of cross-thread Tauri getters, so
  the overlay can initialize even while the main loop is busy. The Settings button waits for the overlay to actually
  appear with a bounded error/timeout path instead of closing behind a missing editor, startup phase timing is
  logged, and saving before close is bounded so a stuck save cannot hold the button forever.
- Desktop Studio workspace previews now derive icon, title, gap and padding sizes from the real monitor bounds and
  the workspace configuration (including signature zoom and tile caps) instead of a fixed oversized icon height.

## [1.0.0] - 2026-12-30

### Added

- Quiet Minimalism settings center with six focused pages (Desktop, Components, Dock, Appearance, Interaction, System),
  aligned sidebar brand header, automatic saving and light / dark / system themes.
- Signature default desktop template: native top-left clock with large time, red accent bar and full English date
  (`Sunday, 20 December 2026`), plus two workspace groups (3 top / 4 bottom) using resolution-relative sizing.
- Component library with real shape previews, instance counts, enable/disable switches and an Edit position action;
  workspace manager and settings archive / import / export / reset.
- Split-arch-and-dot Aevora logo across the settings center, tray, installer, executable and startup resources.
- Product version unified at `1.0.0` across the app, embedded resources and Windows installer.

### Fixed

- Sidebar brand header no longer stretches the 26 px logo to the full header width; the mark is centered over the
  navigation icon column and the wordmark shares the navigation label column.
- Settings window revalidates an unedited snapshot after loading and on focus, so first-run widget defaults can be
  picked up without discarding local edits.
- Dock preview geometry, contrast-aware accent text and workspace layout styles for high-DPI displays.

## [1.0.1] - 2027-01-01

### Changed

- Theme application now ignores unrelated settings and inactive theme resources, updates date variables on minute
  boundaries with a per-day formatter cache and pauses while hidden, and writes runtime CSS atomically only when
  content changes. Rebuilt the bundled optional widget scripts against the updated library.
- Dock activation now reconciles visible windows, cached hidden windows, tray icons and resident session processes
  before cold-launching; ambiguous or failed probes fail closed, repeated clicks coalesce, pending launches clear
  when the matching window appears, and Dock hitbox actions run serially.
- Workspace entry dialog accepts `host:port`, URLs with paths and local paths, and scopes the retry label to the
  failed operation.
- Updated the dev-only `js-yaml` dependency to 4.3.3 to address GHSA-2xrw-5p2q-h55j; `npm audit` reports
  0 vulnerabilities.

### Fixed

- Chrome, Edge and Explorer entries launch through the shell instead of activating a background tray icon.
- Hidden window reveal keeps its best-effort foreground request, and seen app windows are tracked by handle so a
  recycled handle cannot carry an old identity.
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

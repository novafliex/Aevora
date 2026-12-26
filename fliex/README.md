# Maintainer Build & Deploy Helpers

This directory contains Aevora's optional desktop widget sources and maintainer-oriented Windows PowerShell scripts.
These scripts are optional; the public build instructions are in the repository [README](../README.md).

## `build.ps1`

Builds the Aevora frontend and Rust release binaries with `custom-protocol,fliex-local`.

```powershell
# Prerequisites: npm ci has been run
.\fliex\build.ps1

# Reuse an existing dist/ and rebuild only Rust
.\fliex\build.ps1 -SkipUi
```

- Outputs: `target/release/{seelen-ui.exe,slu.exe,slu-service.exe,sluhk.dll,SHA256SUMS,SHA256SUMS.sig}` and
  `target/release/static/`.
- Build log: `target/aevora-build.log`.
- Rust toolchain lookup: uses `AEVORA_RUST_TOOLCHAIN` if set, otherwise a sibling `../toolchain/rust-toolchain`
  workspace toolchain when present, otherwise `cargo.exe` from `PATH`.
- Release artifacts omit debug symbols. The NSIS hook includes `seelen_ui.pdb` only when compiled with
  `AEVORA_INCLUDE_DEBUG_SYMBOLS`.

## `deploy.ps1`

Maintainer deployment helper for a workspace layout with sibling `runtime/` and `backup/` directories. It **requires an
elevated PowerShell** and will stop/restart the `\Seelen\Seelen UI Service` scheduled task. It backs up the current task
definition and runtime files under `backup/deploy-backup-*`, stages new files, and rolls back on failure.

```powershell
# Run only if you intend to replace your local runtime installation
.\fliex\deploy.ps1
```

It deliberately keeps the upstream task/service identifiers (`\Seelen\Seelen UI Service`, `slu-service.exe`) for
compatibility. Do not run it on a machine where you need to preserve a separate Seelen UI installation.

## `sample.ps1`

Samples the Aevora process tree (CPU, private/working-set memory, threads, I/O) to `target/aevora-<label>.csv` by
default (or pass `-out <path>`):

```powershell
.\fliex\sample.ps1 -label idle -seconds 60 -step 5
```

GPU values come from Windows GPU performance counters and are sampled snapshots, not exact averages.

## Optional Widget Sources

`desktop-widget-source/<name>/` contains TypeScript sources and esbuild scripts for the five optional widgets. Build
them directly into the bundled static resource directory:

```powershell
node fliex/desktop-widget-source/notes/build.mjs
node fliex/desktop-widget-source/calendar/build.mjs
node fliex/desktop-widget-source/todo/build.mjs
node fliex/desktop-widget-source/performance/build.mjs
node fliex/desktop-widget-source/focus/build.mjs
```

Each script updates `src/static/widgets/aevora-<name>/`. To use a widget in a running personal profile before an
installer is built, copy that directory to `%APPDATA%\com.seelen.seelen-ui\widgets\aevora-<name>\` and enable it in
Settings → Components. Do not commit user profiles or personal widget data.

## Packaging Notes

- Use `fliex/tauri.package.conf.json` with the Tauri bundler to disable updater artifacts and avoid rebuilding the UI
  inside the bundler.
- `src/build.rs` stages `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` next to release binaries; the installer hook
  copies them into the installation directory. Keep these files present.
- Public installers are unsigned. Do not reuse the upstream development certificate (removed from the current tree).

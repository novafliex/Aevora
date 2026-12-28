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

- Outputs: `target/release/{aevora.exe,aevora-cli.exe,aevora-service.exe,aevora_hook.dll,SHA256SUMS}` and
  `target/release/static/`.
- Build log: `target/aevora-build.log`.
- Rust toolchain lookup: uses `AEVORA_RUST_TOOLCHAIN` if set, otherwise a sibling `../toolchain/rust-toolchain`
  workspace toolchain when present, otherwise `cargo.exe` from `PATH`.
- Release artifacts omit debug symbols. The NSIS hook includes `aevora.pdb` only when compiled with
  `AEVORA_INCLUDE_DEBUG_SYMBOLS`.

## `deploy.ps1`

Maintainer deployment helper for a workspace layout with sibling `runtime-independent/` and `backup/` directories. It **requires an
elevated PowerShell** and will stop/restart the `\Aevora\Aevora Service` scheduled task. It backs up the current task
definition and runtime files under `backup/deploy-backup-*`, stages new files, and rolls back on failure.

```powershell
# Run only if you intend to replace your local runtime installation
.\fliex\deploy.ps1
```

This helper is restricted to the independent supervisor and its own runtime directory.

## `sample.ps1`

Samples the Aevora process tree (CPU, private/working-set memory, threads, I/O) to `target/aevora-<label>.csv` by
default (or pass `-out <path>`):

```powershell
.\fliex\sample.ps1 -label idle -seconds 60 -step 5
```

GPU values come from Windows GPU performance counters and are sampled snapshots, not exact averages. The CSV
retains previously observed child processes until their exact identities exit, reports departed and unmatched
processes, and marks incomplete CPU/I/O delta intervals. Missing memory, thread, handle or GPU counters remain blank
rather than appearing as zero. Summed working set can count shared pages in multiple processes; compare private
bytes as well. See the [Windows acceptance checklist](../docs/windows-acceptance-2026-12-27.md).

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
installer is built, copy that directory to `%APPDATA%\com.novafliex.aevora\widgets\aevora-<name>\` and enable it in
Settings → Components. Do not commit user profiles or personal widget data.

## Packaging Notes

- Use `fliex/tauri.package.conf.json` with the Tauri bundler to disable updater artifacts and avoid rebuilding the UI
  inside the bundler.
- `src/build.rs` stages `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` next to release binaries; the installer hook
  copies them into the installation directory. Keep these files present.
- Public installers are unsigned. Do not reuse the upstream development certificate (removed from the current tree).

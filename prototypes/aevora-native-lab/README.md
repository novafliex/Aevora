# Aevora Native Lab — Phase 3 standalone prototypes

Independent Phase 3 experiments for the Aevora V3 hybrid-native evaluation.
Everything here is a local prototype: it is **not** part of the main Cargo
workspace, never reads/writes Aevora settings or `state.yml`, never registers
startup entries/hooks/services, and is never copied into `runtime/`.

## Prototypes

| Binary | Purpose | Implementation |
| --- | --- | --- |
| `native-clock` | P0 glass clock card | Win32 layered window + Direct2D `ID2D1HwndRenderTarget` + DirectWrite; minute-aligned timer (optional `--seconds`); Per-Monitor V2 DPI |
| `native-tooltip` | P1 tooltip / simple menu surface | Win32 layered window + Direct2D/DirectWrite; event-driven `RegisterHotKey` (Ctrl+Alt+T); D2D/DirectWrite resources are created lazily on first visible paint |
| `native-dock` | P2 minimal native Dock | Win32 layered window + Direct2D/DirectWrite; 12 illustrative shell icons via `SHGetFileInfoW`/`DrawIconEx` (sample paths only, not real activation acceptance); running indicator dots via Toolhelp snapshot; hover scale 1.2×; wheel scroll with whole-icon snap; click opens the item through `ShellExecuteW` **only when `--allow-launch` is passed** (default disabled) |
| `native-shared-host` | Phase 5 feasibility probe (single shared host) | One process, one D2D factory, one DirectWrite factory, one HWND render target shared by the P0 clock card, P1 tooltip card and P2 dock row; used to measure fixed-cost amortization (45.77 MB vs 113.59 MB for three standalone processes) |
| `native-shared-windows` | Phase 5 feasibility probe (multi-window shared host) | One process, shared D2D/DirectWrite factories, text formats and icon source pixels, but **three separate layered top-level windows** (clock / tooltip / dock) with three HwndRenderTargets; measured 45.90 MB median private (all visible) and 44.14 MB with the tooltip hidden (`--hide-tooltip`), showing per-window/render-target marginal cost is small once the factories/formats are shared |

Shared code lives in `src/lib.rs` (D2D/DWrite setup, layered-window transparency,
icon extraction, local time formatting, off-screen BMP snapshot helper). No
third-party source code is copied; only the `windows` / `windows-numerics` crates
from the local cargo cache are used.

## Build (offline, low impact)

Use the workspace toolchain without modifying global environment variables:

```powershell
$w = 'D:\Software\Aevora\toolchain\rust-toolchain'
$env:RUSTUP_HOME = "$w\rustup"; $env:CARGO_HOME = "$w\cargo"
$env:Path = "$env:CARGO_HOME\bin;$env:Path"
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
cd D:\Software\Aevora\source\prototypes\aevora-native-lab
cargo build --offline --release -j 1
cargo test --offline --release -j 1
```

## Run and inspect

```powershell
# Interactive windows (use --exit-after N for timed trials)
.\target\release\native-clock.exe --x 150 --y 980 --exit-after 60
.\target\release\native-tooltip.exe --x 900 --y 900 --exit-after 60
.\target\release\native-tooltip.exe --hidden --no-hotkey --exit-after 30
.\target\release\native-dock.exe --exit-after 60   # launch is disabled by default; uses illustrative sample paths
# Only for an explicit activation trial with verified paths / test probes:
# .\target\release\native-dock.exe --allow-launch --exit-after 30
.\target\release\native-shared-host.exe --exit-after 60
.\target\release\native-shared-windows.exe --exit-after 60
.\target\release\native-shared-windows.exe --hide-tooltip --exit-after 30   # hidden tooltip marginal cost

# Deterministic off-screen renders (no desktop interaction needed)
.\target\release\native-clock.exe   --snapshot D:\Software\Aevora\backup\v3\native-clock-snapshot.bmp
.\target\release\native-tooltip.exe --snapshot D:\Software\Aevora\backup\v3\native-tooltip-snapshot.bmp
.\target\release\native-dock.exe    --snapshot D:\Software\Aevora\backup\v3\native-dock-snapshot.bmp
.\target\release\native-shared-host.exe --snapshot D:\Software\Aevora\backup\v3\native-shared-host-snapshot.bmp
```

Convert the 32-bit BMP snapshots to PNG with Pillow if needed. The clock/tooltip
windows are click-through (`WS_EX_TRANSPARENT` + `HTTRANSPARENT`); the dock is
interactive and uses the layered color key (black = transparent) plus global
window alpha rather than full DirectComposition per-pixel alpha / acrylic blur.

## Sampling (read-only)

`scripts/sample-native.ps1` measures the prototype process tree and the Aevora
process tree with the same normalized CPU / private-bytes semantics as
`E:\Code\周末改动报告\性能版\sample.ps1`:

```powershell
$p = Start-Process .\target\release\native-clock.exe -ArgumentList '--exit-after','75' -PassThru
.\scripts\sample-native.ps1 -PrototypePid $p.Id -OutputFile D:\Software\Aevora\backup\v3\native-clock-60s.csv -Seconds 60 -Step 5
```

`scripts/capture-window.ps1` is retained for non-layered windows; PrintWindow
returns black for layered Direct2D windows, so prefer `--snapshot` plus full-screen
captures when the desktop is unlocked.

## Result summary

See `docs/native-prototype-results.md` for measured numbers, snapshots,
limitations and the 方案 A / Phase 0–2 assessment. Keep this directory out of the
product build; Phase 4 decisions require explicit user confirmation.

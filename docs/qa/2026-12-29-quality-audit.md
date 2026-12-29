# Aevora Quality Acceptance, Performance & Stability Audit (2026-12-29)

Role: QA lead (opencode, independent branch `aevora/qa-audit-20261229`).
Scope: quality acceptance, performance measurement, stability fixes, native Windows protection.
Out of scope: UI redesign, new features, merging `main`, publishing releases.

## 1. Coordination snapshot (Orca)

- Shared working tree: `D:\Software\Aevora\source`, branch `aevora/refactor-20261228`, HEAD `9bf023bd2` (at audit start).
- Agent A (`term_49d154f6...`, OC | Aevora 全局设计系统重构):
  - scope: settings center/global design system/shortcuts/appearance/native desktop menu; merged `settings-qa` commit `fbabb57a6` into uncommitted source; no Release build/deploy/restart/user-config edits yet; will commit + ping QA when stable.
- Agent B (`term_87faadeb...`, OC | Aevora 顶部状态栏与弹出面板重构):
  - scope: top status bar + popup panels redesign; planning/implementation in progress; no deploy.
- QA branch/worktree: `D:\Software\Aevora\qa-audit-20261229`, branch `aevora/qa-audit-20261229` (from `9bf023bd2`).
- Currently deployed/running baseline: `D:\Software\Aevora Desktop\aevora.exe`
  - SHA-256 `4550A60FE298454FF081BAAF16F053DD1459AE084D218F1DD8201CD38DAD9B6B` (previous session build from `9bf023bd2` + app.rs import fix)
  - Started 2026-12-28 23:34:51; running at audit start ~10h35m.

## 3. Environment

- Windows 11 10.0.26200, WebView2 Runtime 159.0.4402.78.
- Displays: primary 2560x1440 (DPR 1.65 / ~165%), secondary 2880x1620 (DPR 2.2 / ~220%).
- Baseline enabled widgets: toolbar (2 monitors), Dock (2 monitors), flyouts, task switcher, desktop shell; settings window closed.

## 4. Baseline performance

All values are for the full Aevora process tree (`aevora.exe`, `aevora-service.exe`, and all
`msedgewebview2.exe` descendants), collected with `fliex/sample.ps1` (CPU = % of all 22 logical
cores; see `docs/performance.md`) and `scripts/qa/process-tree.ps1` (per-process breakdown).

### 4.1 Long-run (process started 2026-12-28 23:34:51; sampled 2026-12-29 10:13-10:14, ~10 h 39 min uptime)

- 6 samples over 60 s, all `deltaComplete=True`.
- 13 processes: `aevora.exe`, `aevora-service.exe`, 11 WebView2 processes (1 browser, 6 renderers, 1 GPU, 2 utility, 1 crashpad).
- Private: 654.6-665.6 MB (mean 663.4, median 665.0); Working Set: 1152.4-1162.8 MB (mean 1160.9).
- Threads: 481-487 (mean 485.3); Handles: 6833-6844 (mean 6841.5).
- CPU: 0.019-0.079% of all cores (mean 0.056%, ~0.012 cores average / ~5.6% of one logical core).
- Raw: `D:\Software\Aevora\qa-evidence\baseline\baseline-longrun-20261229.csv`.

### 4.2 Idle 5-minute sample (10:31-10:37, user video + Orca terminals in background)

- 38 samples over 306 s, all `deltaComplete=True`, 13 processes throughout, WebView2 11 throughout (1/6/1/2/1).
- Private: 663.0-699.4 MB (mean 673.8, median 672.7).
- Working Set: 1153.0-1187.6 MB (mean 1163.9, median 1164.4).
- Threads: 486-500 (mean 489.9); Handles: 6861-6935 (mean 6882.2).
- CPU: mean 0.103% (median 0.080%, excluding first burst sample 0.085% of all 22 cores; ~1.9% of one logical core total tree).
- Raw: `D:\Software\Aevora\qa-evidence\baseline\baseline-idle-5min-20261229.csv`.

### 4.3 Settings window open/close resource release (single cycle)

| Snapshot | Processes | WebView2 (B/R/G/U/C) | Private MB | Working Set MB | Threads | Handles |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Before open (10:21:16) | 12* | 11 (1/6/1/2/1) | 661.0 | 1134.6 | 457 | 6641 |
| Settings open (+5s) | 13* | 12 (1/7/1/2/1) | 928.7 | 1452.8 | 489 | 7084 |
| Closed +3s | 13* | 12* (closing process lingers) | 791.5 | 1315.5 | 466 | 6714 |
| Closed +33s | 12* | 11 (1/6/1/2/1) | 685.1 | 1171.7 | 460 | 6668 |

These four snapshots come from the initial `process-tree.ps1` revision that only rooted at `aevora.exe`;
`aevora-service.exe` (1 process, ~28 threads, ~200 handles, ~3.6 MB private) is not included in the
counts above. Net after one open/close cycle: the settings WebView2 process exits after ~30 s; residual
private +24 MB, WS +37 MB, threads +3, handles +27 (WebView2 cache).

A quick-settings popup triggered via `aevora-cli widget trigger @seelen/quick-settings` added ~110 MB
private / ~100 MB WS while open; the extra WebView2 renderer exited within ~2-3 min after the popup was
dismissed, returning to 13 processes; no permanent process accumulation observed.

## 5. Findings (draft)

### P1 - Liveness false-positive reload storm under transient system stall
- Evidence: `C:\Users\25739\AppData\Local\com.novafliex.aevora\logs\Aevora.log` at 2026-12-29 09:37:14: all visible widgets (toolbar primary/secondary, flyouts, weg primary/secondary) simultaneously logged `Liveness prove failed ... (reload 1/5)` and IPC custom protocol warnings; all re-registered within 1s. No session lock/suspend event in that window.
- Cause: `start_liveness_prove` reloads on the first missed probe after mount grace (`LIVENESS_PROVE_WAIT_TIMEOUT = 3s`, `RetryBudget::timeout` returns `Reload(1)` immediately). A short system-wide stall (>3s, e.g., CPU/IO pressure) misses every visible widget's pong and reloads everything.
- Fix (in this branch): `liveness_policy::MissStreak` + `LIVENESS_PROVE_REQUIRED_MISSES = 2`; the first miss schedules a quick retry after 1 s instead of waiting a full 30 s desktop probe interval; only consecutive misses consume the bounded reload budget; pongs/hide/suspend/mount reset the streak. Unit tests added.
- Files: `src/background/widgets/liveness_policy.rs`, `src/background/widgets/loader.rs`.

### P1 (already fixed in settings-qa commit fbabb57a6, pending final integration verification)
- Baseline `aevora_desktop.rs` installs a permanent `WH_MOUSE_LL` hook and injects simulated Alt to show an Aevora desktop menu, interfering with native Windows desktop input/context menus. `fbabb57a6` removes the hook and lets Explorer own desktop input; must be verified on final integrated build.

### P2 - Service suspend/resume double log
- `aevora-service` log records duplicate "System resuming" lines because both `PBT_APMRESUMEAUTOMATIC` and `PBT_APMRESUMESUSPEND` map to `LifecycleEvent::Resumed`. Functional effect limited (extra log/resume generation); no code change yet.

## 6. Baseline functional evidence (low-load)

(TBD after low-load checks)

## 7. Final integrated build verification (pending agents' stable commits)

(TBD)

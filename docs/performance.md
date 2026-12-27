# Performance Measurements & Methodology / 性能测量与方法

This document records the performance baseline, the measurement method, and what is intentionally **not** claimed
without measurement. Aevora is a Windows desktop shell with WebView2-based widgets, so memory is dominated by the
WebView2 runtime and GPU process; values vary with enabled widgets, wallpaper, open panels and Windows session state.

## 1. Measurement Setup

- Machine: Windows 11 x64, 22 logical processors, 2560×1440 at 150% scaling.
- WebView2 Runtime: `159.0.4402.78`.
- Process tree: `seelen-ui.exe`, `slu-service.exe`, and all child `msedgewebview2.exe` processes of the Aevora host (CPU
  time = `KernelModeTime + UserModeTime` delta; CPU % = delta / elapsed / logical processors × 100; WS = working set;
  Private = private bytes).
- Sample: warm idle desktop after startup, 15 s window, no input automation during the sample. Values are rounded and
  fluctuate with background activity, so small differences are noise.
- The pre-audit baseline below was taken on 2026-12-26 19:56 local time with the previously deployed build. The
  post-audit value is filled in after rebuilding and redeploying the audited branch.

| Snapshot                               | Processes | WebView2 children | Working Set |  Private | CPU (% of all 22 logical cores) | Threads | Handles |
| -------------------------------------- | --------: | ----------------: | ----------: | -------: | ------------------------------: | ------: | ------: |
| Before audit (deployed build, 15.38 s) |         8 |                 6 |    574.5 MB | 394.5 MB |                          0.055% |     315 |    4627 |
| After audit (rebuilt branch, 15.26 s)  |         8 |                 6 |    649.1 MB | 323.7 MB |                          0.047% |     303 |    4489 |

A first post-deploy sample 80 s earlier gave WS 671.6 MB / Private 322.7 MB / CPU 0.051% / 318 threads / 4,560 handles;
the spread reflects WebView2 working-set/cache settling. Private memory and thread/handle counts were lower than the
pre-audit sample (394.5 → 323.7 MB, 315 → 303 threads, 4,627 → 4,489 handles); working set was higher (574.5 → 649.1 MB)
and CPU was essentially unchanged (0.055% → 0.047% of all cores). These are single 15 s samples with different process
age, so they indicate "no regression" rather than a proven universal memory reduction.

Per-process breakdown before audit (Private MB): GPU process 167.7, shared renderer 89.5, `seelen-ui.exe` 77.8, browser
process 41.1, utilities 10.9 + 8.0, `slu-service.exe` 3.8, crashpad 3.1. After deploy, the host process was 55.5 MB and
WebView2 children totalled ~267 MB Private.

> Earlier internal development runs recorded lower private memory (about 330–350 MB after the shared-renderer and GPU
> flag work, and 618–642 MB with four independent WebView2 renderers before sharing). Those were separate runs with
> different widget/settings state and are not directly comparable to the snapshots above. This document treats only
> same-session before/after samples as comparable.

## 2. Existing Optimizations in the Codebase

- **Shared WebView2 renderer** (`--process-per-site`): enabled through the `unstableOptimizations` experiment; reduces
  multiple renderer processes to one shared renderer. Kept opt-in because a renderer crash affects all sharing widgets.
- **GPU flags**: keeps hardware compositing/rasterization while disabling OOP rasterization, zero-copy and accelerated
  video decode for the tiny desktop widgets.
- **Lazy panels**: quick settings, network, Bluetooth, media and calendar panels close after 2 s hidden; apps menu 5 s;
  tooltip/preview/context menu 30 s. Hidden panels release their WebView instead of staying alive for 30 s.
- **Desktop widget liveness**: 30 s probe interval instead of 5 s; hidden WebViews skip liveness pings; hidden
  non-critical widgets request WebView2's low memory target.
- **Event-driven work**: cursor tracking only runs with subscribers; network scanning only while the network panel is
  visible; media progress ticks only while playing and visible; the native clock schedules the next timer to the next
  minute/second boundary instead of always ticking every second.
- **Frame/watchdog thread**: `aevora_desktop` creates its edit overlay/timer only while the edit mode is open (30 ms
  `SetTimer`); the right-click desktop hook lives on a dedicated message-loop thread. The low-level mouse hook is
  permanent while the app runs (a residual input-path cost; see audit report).
- **Local build defaults**: `fliex-local` avoids upstream telemetry/backup/session timers and logs at `Info` level.

## 3. Changes in This Audit

- Focus Timer widget now updates its DOM once per second instead of every 250 ms. It displays whole seconds only, so
  this removes 3 unnecessary timer wakeups/DOM updates per second while a timer is running. The widget is disabled in
  the baseline profile, so it does not change the idle snapshot above.
- The default Windows release payload omits `seelen_ui.pdb` (commit inherited from `main`), avoiding a ~52 MB debug
  symbol file in the installer archive.
- Repository cleanup removes ~44 MB of unused upstream documentation screenshots, internal prototypes/logs and
  duplicated widget build outputs from the tracked tree. This improves clone/fetch size and does not change runtime
  behavior.

## 4. How to Reproduce

```powershell
# From the repository root while Aevora is running
.\fliex\sample.ps1 -label idle -seconds 60 -step 5
```

Or use a process-tree snapshot in PowerShell as described in the audit workflow. The optional CSV is written to
`target/aevora-idle.csv` by default.

## 5. Not Verified / Limitations

- Long-duration idle (5 minute, 2 hour, overnight) and battery/energy-saver behavior: **not re-measured in this audit**.
- Multi-monitor/DPI combinations, fullscreen game mode, WeChat/QQ Music playback, lyrics, WiFi/Bluetooth/brightness/
  volume interactions: **not re-measured in this audit** (see [`audit-report.md`](audit-report.md) for prior status).
- Installer size of the new build and post-install behavior: **not verified** unless recorded in the audit report.
- GPU utilization and power draw are state-dependent and were not continuously sampled; no GPU percentage claim is made
  here.
- Target "idle process tree under 150 MB" is **not met** by this WebView2-based branch; the remaining memory is
  primarily the WebView2 GPU/browser/renderer baseline plus the Rust host (see breakdown above).


## 6. Phase 1 independent build — measurement checklist (2026-12-27)

The historical measurements above are for the earlier deployment and cannot be treated as the current independent
build's baseline. Use a newly built, hash-identified installer on a Windows test machine. Record exact Git commit,
installer SHA-256, OS/WebView2 version, display topology and scale, enabled widgets/profile, power mode and process age.
Take a matching before/after profile using the same machine and conditions; repeat each comparison at least three times.

The sampler now includes Aevora host, service and CLI roots plus descendant processes, handle count and WebView2 process
counts by browser, renderer, GPU, utility, crashpad and unknown roles. It does not export command lines. CPU and I/O deltas
only compare matching PID **and creation time** with monotonic, available counters. New or recycled IDs are reported
as unmatched; previous identities missing from the current sample are reported separately as departed. Even when all
remaining processes match, a departed process could have consumed resources before exit. Use `deltaComplete=True`
for comparable CPU/I/O intervals; incomplete intervals are lower bounds, not complete CPU measurements. Previously
observed descendants remain in the tree while the exact PID and creation time are still alive, even if their parent
exited. Sampling cannot detect a process that starts and exits entirely between two snapshots, even when
`deltaComplete=True`. Blank memory,
GPU, thread or handle values mean the full metric was unavailable, not zero. GPU is blank when no process counter
matches (a real counted zero stays zero). Earlier CSV schemas are preserved; choose a new `-out` or use the default
generated filename. Working Set is a sum of per-process resident pages and may count shared pages more than once;
compare Private Bytes and equivalent conditions as well.

```powershell
# Run on the new Windows build and use unique labels for each repetition.
.\fliex\sample.ps1 -label cold-first-60s-r1 -seconds 60 -step 1
.\fliex\sample.ps1 -label idle-5min-r1 -seconds 300 -step 5
.\fliex\sample.ps1 -label idle-30min-r1 -seconds 1800 -step 10
.\fliex\sample.ps1 -label steady-2h-r1 -seconds 7200 -step 15
.\fliex\sample.ps1 -label widgets-toggle-r1 -seconds 300 -step 5
# Pure synthetic checks (no process query or desktop changes):
.\fliex\sample.test.ps1
```

For cold start, separately record the elapsed time from launching the installed binary to the first responsive desktop
and Dock. Start the `cold-first-60s` capture as soon as the process is visible; the script cannot measure pre-process
startup. For the toggle capture, annotate timestamps for component enable, hide and disable, and verify the corresponding
WebView2 processes are released rather than merely hidden where applicable. Compare full-tree Working Set, Private Bytes,
CPU, threads, handles and WebView2 process counts at the specified checkpoints. Include crash/restart, sleep/wake,
full-screen and multi-monitor behavior in the independent Windows acceptance log. No new Windows resource numbers were
measured during the Linux cloud audit.

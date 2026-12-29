# Aevora Quality Acceptance, Performance & Stability Audit (2026-12-29)

Role: QA/acceptance lead (OpenCode, independent QA worktree `D:\Software\Aevora\qa-audit-20261229`,
branch `aevora/qa-audit-20261229`). Scope: quality, performance, stability, native Windows
protection. Out of scope: UI redesign, new features, merging `main`, publishing releases.

## 1. Final status

- Integrated source branch: `aevora/qa-integration-20261229` in `D:\Software\Aevora\source`.
- Commit chain:
  - `1bacbe779` feat: unify Aevora desktop design, settings and popovers (Agent A + Agent B stable stop, clean tree).
  - `6eb97e9b3` fix(widgets): tolerate transient liveness misses before reload (QA cherry-pick of `af23b64fe`).
  - `e8bbddf58` fix(security): keep style-src unsafe-inline effective for runtime styles (QA).
  - `daf97df22` fix(toolbar): suppress hover tooltips on top-right items (Agent A, user-requested; rebuilt with `e8bbddf58`).
  - This report + QA regression tests (`scripts/qa/settings-persistence.test.mjs`, `native-desktop.test.mjs`).
- Final deployed artifact: `D:\Software\Aevora Desktop\aevora.exe`, SHA-256
  `99B18878979A1DCA0C8D397D682BF08361523094B8EAC69D851B5153FBDFE67B` (frozen copy:
  `qa-evidence\final\aevora-final-daf97df22.exe`). Built with `fliex\build.ps1 -SkipUi` from
  `daf97df22` + `dist` containing the tooltip fix (assets generated 13:53:09, dist updated 13:45:53).
  `aevora_hook.dll` unchanged from 12:39:53 build; static widgets/junction deployed.
- Backups of previous installed artifacts: `backup\desktop-qa-20261229130201` (first refactor build),
  `backup\desktop-qa-20261229135256` (CSP-only interim build), earlier installed baseline backup.
- Runtime after testing: `aevora.exe` PID 10340 (started 14:34:20 after abnormal-exit recovery),
  Aevora desktop active (native tray hidden), settings/popups closed, no CDP/debug port.
  `settings.json` is byte-identical to `qa-evidence\pre-final-config\settings.json`;
  `aevora-appearance.json` has `onboardingDone=true`, `themeMode=system` (new file created by this
  release); DND state restored to its initial ON; wallpaper untouched.
- Note: after final artifact freeze, another local Codex session began editing `source` (files
  modified 14:10–14:33, e.g. `desktop_template.rs`, native desktop/reference files) and ran its own
  cargo build. Those edits appeared after our build started (13:52) and are NOT part of the frozen
  tested binary or our commits; QA left them untouched.

## 2. Environment

Windows 11 10.0.26200, WebView2 Runtime 159.0.4402.78, Intel Core Ultra 7 155H (22 logical CPUs).
Displays: primary 2560x1440 DPR 1.65 (165%), secondary 2880x1620 DPR 2.2 (220%).

## 3. Build, test and static verification (final integration HEAD `daf97df22`)

- `npm test`: 171 + 38 passed, 0 failed (`qa-evidence\final\npm-test-final-head.log`).
- `npm run type-check`: 0 errors / 0 warnings (`type-check-integration.log` on `e8bbddf58`;
  `daf97df22` re-run by Agent A: 0 errors / 0 warnings).
- `npx oxlint --deny-warnings`: passed (0 findings).
- `node --test scripts/qa/settings-persistence.test.mjs scripts/qa/native-desktop.test.mjs`:
  9/9 passed (`unit-tests-integration.log`): auto-save coalescing, failure rollback, lost
  acknowledgement recovery, pending edit/rejection, restart indicator, native desktop hook removal,
  editor-only right-click, tray edit/component/settings entries.
- `liveness_policy.rs` unit harness: 6/6 passed (transient miss needs 2 consecutive failures, pong/
  resume resets budget, mount grace, legacy client, retry cooldown).
- Release build succeeded (aevora 13:52–14:14, sluhk rebuilt 14:41); installed hash verified.
- Raw test/evidence logs: `D:\Software\Aevora\qa-evidence\final\`.

## 4. Findings (P0/P1/P2) with root cause and status

### P0 — none found.

### P1-1 — Widget liveness false-positive reload storm (partially mitigated, still reproducible under >7 s stall)
- Baseline evidence: at 2026-12-29 09:37:14 (and 12-28 23:06/23:17) all visible widgets
  (`toolbar x2`, `flyouts`, `weg x2`, settings) logged `Liveness prove failed ... (reload 1/5)` and
  reloaded within 1 s; no lock/suspend event. Root cause: first missed 3 s probe consumed reload
  budget immediately (`RetryBudget::timeout -> Reload(1)`).
- QA fix (`af23b64fe` -> `6eb97e9b3`): `MissStreak` policy requires 2 consecutive misses; first miss
  retries after 1 s; pong/hide/suspend/mount reset streak; bounded budget still works; 6 unit tests.
- Final-build result: no reloads during cold start, 5 min idle, or 90 s post-restart audit. However
  one all-widget reload still occurred at 14:24:01 on the final build during the heavy machine-wide
  stall caused by an external concurrent Rust LTO build (all widgets failed both probes, i.e. >~7 s
  stall; IPC warnings at 14:24:05). No reload loop; all widgets re-registered.
- Status: **partially fixed** (`P1` remains under long system stalls). Recommended follow-up:
  increase required misses/timeout (e.g. 3 misses or 15–20 s total), do not consume `RetryBudget` on
  the first reload, and/or suppress probes during detected CPU/IO/session stalls. Files:
  `src/background/widgets/liveness_policy.rs`, `src/background/widgets/loader.rs`.

### P1-2 — Native Windows desktop input interception (fixed, verified on final build)
- Baseline installed a permanent global `WH_MOUSE_LL` hook and simulated Alt to show an Aevora menu.
- Fix in `fbabb57a6` (integrated in `1bacbe779`): removed hook/input injection; Explorer owns normal
  desktop input; only the desktop edit overlay handles right-click; tray provides edit/component/
  settings entries. Files: `src/background/aevora_desktop.rs`, `src/background/aevora_tray.rs`.
- Final verification: static tests 3/3 pass; real `Win+D` + right-click on Aevora desktop showed the
  genuine Explorer context menu (查看/排序方式/刷新/显示设置/个性化/通过 Zed 打开/在终端中打开),
  screenshot `qa-evidence\final\shots\QA-native-desktop-menu.png`; Esc dismissed; no Aevora menu.

### P1-3 — Production CSP blocked all runtime inline styles / AntD cssinjs (found in final validation, fixed)
- Evidence: console `Applying inline style violates ... style-src ... 'unsafe-inline' 'nonce-...'`
  (spec: nonce makes `'unsafe-inline'` ignored). In production the old build had zero-sized AntD
  switches (`0x0`), unstyled onboarding modal (raw page flow, no overlay/card), and select dropdown
  rendered static in layout. Tauri injects a nonce into `style-src` at compile time, breaking
  runtime `<style>` tags and `style` attributes.
- Fix `e8bbddf58`: `src/tauri.conf.json` adds `"dangerousDisableAssetCspModification": ["style-src"]`;
  `script-src` nonce/hash protection is retained; CSP still allows `'self' 'unsafe-inline'` styles.
- Final verification: 0 CSP console errors after reload/interactions; switches 28x16; select
  dropdown `position:absolute` 150x73 with shadow; onboarding modal styled 640x424 with overlay/card
  (screenshots `QA-final-onboarding.png`, `QA-final-onboarding2.png`, `QA-final-select.png`).

### P2-1 — Unnecessary hover tooltips on top-right toolbar buttons (fixed, verified)
- User feedback; fix `daf97df22`: suppress `data-tooltip` for `placement="right"` toolbar items and
  nested evaluated buttons (`Item.svelte`, `Evaluated/Unknown.svelte`), keep click-to-open.
- Final verification on both monitors: right cluster items have `data-tooltip=null`, nested
  tooltip attrs `0`, `rightTooltipAttrs=0`; quick-settings still opens/closes via click.

### P2-2 — Quick-settings popup WebView renderer not released after close (new regression observation)
- Final build: popup open adds one renderer (14 procs/12 WebView/7 renderers; Private +141 MB, WS
  +153 MB, threads +35, handles +479 vs pre-open). Clicking the toolbar icon again closes the popup
  window, but the extra renderer was still alive at 40 s, 70 s and **180 s** after close (Private
  +~81 MB, WS +~108 MB vs pre-open; memory slowly decays: 735->670 MB private). Baseline exited the
  popup renderer within ~2–3 min. Popup mutex/Esc/lifecycle still functionally works; needs Agent B
  to check whether hidden quick-settings WebView should be closed/destroyed (or reused) instead of
  staying resident. No unbounded accumulation proven in one cycle; abnormal restart cleared it.
- Evidence: `cycle0-baseline.json`, `popup-open.json`, `popup-after-click2.json`,
  `popup-closed-40s/70s/180s.json`, `interim-snapshot.json`.

### P2-3 — Service suspend/resume duplicate log lines (unchanged, not retested)
- `aevora-service` maps both `PBT_APMRESUMEAUTOMATIC` and `PBT_APMRESUMESUSPEND` to `Resumed`,
  producing duplicate "System resuming" log lines. No functional impact observed; no code change.

### P2-4 — Minor log noise
- `icon_extractor: No shortcut found for umid Windows.ActionCenter.SmartOptOut` (13:14);
  `tauri::manager asset not found: favicon.ico` on cold start (14:25:18);
  transient `slu_ipc Failed to send error response: 管道正在被关闭 (os error 232)` (14:21:29);
  IPC custom-protocol fallback warnings during the 14:24 liveness reload. Non-blocking.

## 5. Final functional verification matrix

| Area | Status | Actual evidence on final build |
| --- | --- | --- |
| Onboarding / settings routes | Verified | 6 routes `/desktop /components /dock /appearance /interaction /system` render new headings/content; onboarding step 1–3, back, skip, replay via System→高级设置→重新查看新手引导; modal styled after CSP fix; `onboardingDone=true` persisted in `aevora-appearance.json`. |
| Settings auto-save & recovery | Verified | `suspendOnGameMode` false→true→false persisted in real `settings.json` (restored false, file now identical to pre-final backup); theme switch 外观→深色 updated `themeMode:"dark"`, restored `system` live; unit tests cover failure rollback, lost ack, burst coalescing, pending edits; restart recovery observed (appearance/settings persisted across quit/restart). |
| CSP fix (modal/switch/select) | Verified | 0 CSP console errors; switch 28x16; select dropdown absolute 150x73; onboarding modal 640x424; screenshots in `shots/`. |
| Top toolbar (dual screen) | Verified | DPR 1.65/2.2; left empty; center date/time; right 6 uniform 24 px items (keyboard 中, network, media, power 79%, notifications real count 5, quick settings); tooltip attrs removed on right cluster both screens. |
| Quick settings v2 | Verified (data + DND) | Real Wi-Fi `360WiFi-8D2DE7`, Bluetooth on, dark mode on, brightness 20%, volume 10%, battery 79% 已充满·更长续航; DND tile pressed true→false→true (toggled and restored); custom shortcuts link present. |
| Popup mutex / Esc / close | Verified/partial | Earlier final-refactor run: opening network popup from toolbar replaced quick settings (single large popup); Esc closed after focus; final build quick-settings toggle open/close verified physically. P2-2 renderer linger noted. |
| Native desktop protection | Verified | `desktop windows`: native Shell_TrayWnd visible, Aevora windows hidden; `desktop aevora`: tray hidden, 6 windows restored, logs `Desktop switched`. Real Explorer context menu on right-click (screenshot). Normal `aevora-cli quit` clean; abnormal `Stop-Process -Force` (PID 31924) recovered by service (`failure #1/5`, restart 500 ms, reconnected/reset crash counter, new PID 10340 14:34:20), recovered to native desktop safe mode then switched to Aevora desktop. |
| Widgets / Dock / media / apps | Partial | Both-screen layout, native clock, Dock and toolbar rendered in screenshots; Signature layout file created. Final-build not re-executed: Dock click/launch/exit-removal/multi-window grouping, WeChat chat activation, UU launch, QQ Music media/lyrics/playback (apps not started to avoid disturbing logged-in user sessions), widget drag/layout save, wallpaper change via file dialog (baseline binary verified real file change/persist/restore; final build only preview/current wallpaper read). |
| System controls | Partial | Read real values for Wi-Fi/Bluetooth/brightness/volume/battery; DND toggle verified. Not toggled on final build: Wi-Fi/Bluetooth hardware switches (network/session risk), brightness/volume sliders, Windows dark mode toggle, notifications clear/send. |
| Multi-display / window behavior | Partial | DPR 1.65/2.2 and dual-screen toolbars/docks verified; fullscreen game/office policy, window snap and native window-manager behavior not re-exercised on final build (default native Windows management shown in Interaction page). |
| Uninstall recovery | Not executed | Destructive on user's live installation; only static/config backup evidence exists. |

## 6. Performance (final build vs baseline)

All full-process-tree values include `aevora.exe`, `aevora-service.exe`, all WebView2 children
(CPU = % of all 22 logical cores; `fliex/sample.ps1` / `scripts/qa/process-tree.ps1`).

### 6.1 Cold start (final)
`final-cold-timings.json`: Tauri ready **364 ms**, desktop switch issued 506 ms, desktop active seen
true, both shell-bar registrations **3486 ms**; total observed 92.6 s. 90 s sample (35 rows,
`final-cold-sample.csv`): 13 processes / 11 WebView2 (1 browser, 6 renderers, 1 GPU, 2 utility,
1 crashpad) after startup; Private median 578.6 MB (last 557.3), WS median 1129.9 MB (last 1116.4),
threads last 437, handles last 6429; CPU idle median 0.09% (startup burst 19.1% first sample).

### 6.2 Idle 5 minutes (final, after abnormal-exit restart, 14:34–14:39)
36 samples (`final-idle-5min-20261229.csv`, 303.7 s):
- 13 processes / 11 WebView2 / 6 renderers throughout; one 5 s sample transiently showed 2 GPU
  processes (14 procs/12 WebView) then returned to 13/11.
- Private: 554.4–601.1 MB (mean 565.0, median 562.9).
- Working Set: 1139.1–1205.5 MB (mean 1148.8, median 1144.2).
- Threads: 414–448 (mean 427.4); Handles: 6415–6861 (mean 6455.3).
- CPU: 0.017–0.210% of all cores (mean 0.092%, median 0.091%).

Comparison (baseline long-run 10h39m vs final 5min idle): 13/11 processes/WebViews both; Private
663.4→565.0 MB (-14.8%); WS 1160.9→1148.8 MB (-1.0%); threads 485→427 (-12%); handles 6842→6455
(-5.7%); CPU mean 0.056% (long-run) vs 0.092% (idle sample, includes periodic work).

### 6.3 Settings open/close (final, one cycle)
`cycle0-baseline.json` → `cycle1-settings-open.json` → `cycle1-settings-closed-5s/40s.json`:
- Baseline: 13 procs / 11 WebView / 6 renderers, Private 567.27 MB, WS 1127.94 MB, threads 415, handles 6366.
- Open +6 s: 14 / 12 / 7, Private 861.54 (+294.3 MB), WS 1469.0 (+341.1 MB), threads 445, handles 6800.
- Closed +5 s: 13 / 11 / 6, Private 698.02 MB, WS 1257.44 MB.
- Closed +40 s: 13 / 11 / 6, Private 594.18 (+26.9 MB), WS 1159.12 (+31.2 MB), threads 420 (+5), handles 6388 (+22).
Settings renderer exited within 5 s (faster than baseline ~30 s); residual matches baseline (~+24–37 MB).

### 6.4 Quick-settings popup (final)
- Pre-open baseline: Private 594.18 MB, WS 1159.12 MB, 13 procs / 6 renderers.
- Open: 14 / 7 renderers, Private 735.35 MB (+141.2), WS 1312.05 MB (+152.9), threads 450, handles 6845.
- Closed visually (toolbar icon click): +40 s 692.01 MB / 1281.23 MB; +70 s 669.88 / 1261.92;
  +180 s 675.52 / 1267.08, still 7 renderers (see P2-2). No state leak beyond resident hidden WebView
  observed; subjective UI remained responsive.

### 6.5 Not run on final build
- 30 min and 2 h idle runs on final build (time budget); baseline 10h39m long-run remains the
  long-horizon reference.
- Dedicated fullscreen-game/video/office background profiling (the 5 min sample ran while the user's
  Chrome/video + Orca/Codex processes were active, so it represents background load but without a
  controlled fullscreen case).
- Repeated (multi-cycle) settings/popup open-close leak test beyond the single cycle above.

## 7. Remaining items / hand-offs

1. **Liveness (P1 follow-up)**: consider stronger stall tolerance as described in P1-1.
2. **Quick-settings renderer release (P2-2, Agent B)**: check WebView lifecycle/close vs hide after
   popup dismissal so hidden renderer releases (~80–110 MB).
3. **Dock/apps/wallpaper/widgets/system controls/uninstall** not re-exercised on final build
   (see section 5) need a real-session pass when safe (logged-in WeChat/QQ Music/UU, wallpaper file
   picker with ASUS Shifter restoration, Wi-Fi/Bluetooth toggles, uninstall on isolated install).
4. **Source tree hygiene**: external Codex edits (14:10–14:33) and its build were not part of the
   frozen tested binary; reconcile separately before shipping those changes.

## 8. Evidence index
- `D:\Software\Aevora\qa-evidence\final\`: `aevora-final-daf97df22.exe`, logs (`*-log`), timings/JSON
  snapshots, `final-cold-sample.csv`, `final-idle-5min-20261229.csv`, `shots\*.png`.
- Baseline: `qa-evidence\baseline\*`; pre-test configs: `qa-evidence\pre-final-config\*`;
  installed backups: `backup\desktop-qa-*`.
- QA helper scripts: `scripts/qa/process-tree.ps1`, `cold-start.ps1`, `settings-persistence.test.mjs`,
  `native-desktop.test.mjs`; ad-hoc probes/screenshots under `%TEMP%\opencode\aevora-shots`.

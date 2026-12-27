# Aevora cloud audit — round 16 (2026-12-27)

Continuation at edd7135c. Scope: widget reconciliation bursts, status publication and lazy first trigger.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 9e0043fc | Every settings or monitor notification spawned a new reconciliation thread, while separate contains/insert calls could replace a deployment concurrently. Keep synchronous deployment registration ordered, use atomic get-or-insert, and coalesce asynchronous passes into one temporary worker with one pending pass. Keep priority startup order without scanning priorities again. Skip a queued WebView build if its pod was removed or replaced before work starts. | Three concurrency tests (800 requests during a blocked pass yield only one additional pass; reentrant request and panicked pass recover). Windows x64 target worker and focused actual manager typechecks passed with platform/application behavior stubbed. |
| d6430f92 | Each pod status change previously spawned a complete snapshot thread. Coalesce these replaceable snapshots without holding registry locks during emission. Lazy single/monitor widget activation now ensures its addressed pod exists before queuing, rejecting unavailable instances rather than storing a never-deliverable trigger. | Three trigger availability tests; focused manager/status typecheck passed. Complete frontend suite 160 passed (no frontend source change). |

This is a structural reduction in redundant threads and scans, supported by a synthetic burst test only. No real Windows CPU, memory, latency or process-tree measure was performed.

## Windows acceptance

- Repeated settings edits and hot-plug/disconnect monitors while widgets are starting. Verify one reconciler at a time, Dock/toolbar/wall priority still starts first, no duplicate or orphan windows, and last setting applied.
- Trigger settings or another lazy widget immediately after startup or resource change; first click works without a second click. Request an unavailable monitor instance; confirm explicit error and no stale queued activation.
- Toggle game mode and Aevora/Windows desktops rapidly during a cold WebView2 build. Verify suspended widgets do not reappear unexpectedly, the taskbar recovers, settings remain accessible, and the newest widget state is emitted to toolbar/Dock.
- Observe actual native thread count, handle count and full WebView2 process tree under the existing performance protocol before claiming any real percentage improvement.

Next: audit the pending trigger/dismiss event ordering and main-thread emissions still made under pending-map locks, then address safe cleanup of stale pending records and the remaining window lifecycle cases.

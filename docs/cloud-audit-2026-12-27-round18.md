# Aevora cloud audit — round 18 (2026-12-27)

Continuation at 015e54f0. Scope: WebView2 liveness, explicit recovery, native window identity snapshots, and idle memory policy.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 0d8347e6 | Liveness tasks previously restarted by label alone, accepted uncorrelated pongs, could repeatedly reload a slow-remounting widget, and treated a failure to create as unrecoverable until app restart. Bind liveness and reload work to the original pod id; use per-probe tokens (legacy null acknowledgement allowed until a tagged response); reset budget on healthy/hidden/resumed state, and grant mount/reload grace with bounded retries. Explicit retry after a failed creation has a cooldown and fresh pod identity; it does not add an automatic retry loop. Remove liveness event listeners on pod drop. Cache native window identity during WebView creation outside deployment locks; use direct native visibility and the cached identity for debug/status snapshots, and apply current WebView2 idle-memory policy via the latest atomic target outside the attach lock, rather than stale queued transitions. | Five new pure policy tests, eight tests in focused actual loader fixture including explicit re-keyed retry, cached HWND and old-task-versus-new-pod checks; focused Windows x64 loader and updated trigger/status-handler typechecks passed with platform effects stubbed. |

160 frontend tests, typecheck, oxlint and production UI build passed. The host entrypoint echoes probe tokens while retaining compatibility with legacy pings. The Windows full application remains blocked in this cloud environment by missing MSVC toolchain dependencies, established in round 17. No new installer or real Windows CPU/memory/latency measurement was executed.

## Windows acceptance

- Force a WebView creation failure and retry by clicking again after the cooldown. Confirm only the intended pod is recreated; a rapid series of clicks does not create multiple running WebViews.
- Simulate a sluggish first mount, slow reload, session lock/unlock, hidden then shown widget, and widget replacement while a liveness timeout is pending. Ensure there are no useless restarts; an old pod must never reload the replacement. Check bounded failure handling and ordinary healthy pongs.
- Rapidly hide/show noncritical built-in widgets and confirm the final WebView2 memory target corresponds to actual visibility; critical Dock/toolbar/flyouts/task-switcher/window-manager/wallpaper widgets remain excluded.
- Cold-start and repeatedly open/close settings and widgets, inspecting HWND/status snapshots and verifying no main-thread wait or duplicate listeners. Test Windows shell recovery, task-switcher and focused-app behavior and the full process tree in the real installer.

Next: inspect lifecycle cases still missing automatic recovery evidence and bounded queues/caches; then consolidate the Windows acceptance checklist and verification commands. Avoid repeating the blocked MSVC build or making speculative changes just to consume quota.

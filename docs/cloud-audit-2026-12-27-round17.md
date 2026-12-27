# Aevora cloud audit — round 17 (2026-12-27)

Continuation at b4c48e9e. Scope: ordered widget trigger/dismiss delivery, stale pending records and native-build limits.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| a46fc7fc | Status and dismissal handlers formerly emitted WebView events under the pending-trigger map lock, risking a main-thread stall; immediate ready triggers and delayed triggers could race. Use a bounded ordered dispatcher outside the map/registry locks. Preserve every accepted ready action (important for Alt-Tab/task-switcher steps), retain only the latest waiting action, cancel stale queued actions on dismissal, bind delivery to the original pod identity, defer reloading pods without reordering accepted steps, and clean stale records on pod drops or failed creation. Status updates and attachment request dispatch without holding the pending map. A successful IPC now means action queued; delivery failure is logged by the dispatcher instead of blocking the caller on the main thread. | 12 pure queue tests; 19 tests in focused actual dispatcher/worker/trigger harness including a delivery test asserting the pending lock is not held, FIFO is preserved and stale pod actions are skipped. Windows x64 targeted fixture typecheck (including tests) passed; platform WebView/message-loop behavior stubbed. 160 portable frontend tests passed. |

## Full application build attempt

A second bounded full Windows x64 target check progressed through additional dependencies but could not verify the application: zstd-sys required MSVC lib.exe, absent on this Linux computer, and aws-lc-sys failed using the available C compiler for the MSVC target. Other dependent jobs continued until the 180-second bound (exit 124). This is concrete environment/toolchain failure evidence, not a successful app build or a verified current installer. Do not repeatedly retry the same missing-toolchain build; run the complete native Windows CI/build on Windows.

## Windows acceptance

- Rapidly press Alt-Tab/Shift-Alt-Tab while the switcher is already ready: every accepted direction event must advance once, in request order. Check delayed first mount and key release/confirmation.
- Open/dismiss a context menu, tooltip, or lazy settings window in quick succession during creation and reload. The final action should win; check no old pod receives a late action, and stale queued records are removed.
- Suspend/resume the shell or enter/exit game mode while actions are queued and WebViews are being destroyed. Check the native desktop, tray, settings and app switcher remain usable, with no deadlock. Exercise a creation failure, bounded queue behavior and restart.
- The queue rechecks pod identity and readiness before emission; a window destroyed in the final dispatch race still needs real Windows stress testing. No real Windows CPU/memory/latency measurement or new package was tested.

Next: inspect liveness/retry behavior after creation errors, and native event/subscription and lifecycle cleanup. Prioritize externally observable P0/P1; avoid further full-application cross-build attempts until a Windows toolchain is available.

# Aevora cloud audit — round 19 (2026-12-27)

Continuation at 4822bb11. Scope: desktop state transitions, service intent ordering and native Windows fallback.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 3d962078 | Tray and CLI desktop switches previously changed the active flag before unsynchronized side effects; failed activation could leave a hidden native taskbar, failed restore was not retryable by selecting Windows again, and asynchronous service hide/restore requests could arrive out of order. Serialize mode transitions, roll back failed activation to Windows, track unconfirmed restore and retry before another activation. Keep the native taskbar if Dock is disabled. Recheck desired visibility inside a taskbar request gate and await service IPC acknowledgement; attach Explorer guard only after the service accepts a still-current hide intent. Coalesce shell-driven hide requests away from the raw event hook. Bound guard detach acknowledgement wait, request recovery again after a late successful detach, and gate retries/recreated taskbars against current desktop and Dock state. Coalesce native clock adoption and cancel it when disabled or the Windows desktop/game mode is active. | Six pure tests covering failed activation and rollback, retryable restore, slow hide/restore ordering, stale guard attach, and late detach recovery. Focused Windows x64 actual tray/taskbar request integration typecheck passed with IPC/window effects stubbed. 160 frontend tests passed; frontend code unchanged. |

The service hide acknowledgement establishes that the hide intent was accepted, not that every taskbar has become hidden. Actual Explorer hooks, taskbar visibility, service recovery, native desktop switch and installer still need Windows runtime acceptance. The existing blocked MSVC build was not repeated.

## Windows acceptance

- Switch Windows → Aevora → Windows quickly, including competing CLI and tray commands. Verify the final mode matches the requested transition, native taskbar is accessible in Windows mode, and the guard never reattaches after deactivation.
- Disable Aevora Dock before switching to Aevora; the Windows taskbar must remain available. Toggle Dock while switching and when Explorer restarts.
- Simulate unavailable service, failed activation, delayed/missing guard detach response and service restore timeout. Activation must roll back to Windows; an unconfirmed restore must be retryable from the Windows menu and must not allow a new activation to bypass recovery. Confirm no permanent taskbar concealment.
- Check secondary displays, taskbar recreation, Explorer relaunch, crash/exit/stop/uninstall, pending classic adoption and game mode. Do not claim this checklist has passed until executed against a newly built Windows package.

Next: review any remaining genuine high-priority desktop lifecycle or performance findings and consolidate actionable Windows acceptance instructions; no more failed MSVC retries from this Linux host.

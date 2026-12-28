# Aevora cloud audit — round 11 (2026-12-27)

Continuation at 0228a552. Scope: crash-safe native taskbar state, service stop/uninstall ordering, and settings/permission write integrity.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| f6579bef, bf5e2d58 | Taskbar original flags were process-local, so abnormal service exit could lose them. Store validated original/applied flags atomically before hiding, scope recovery to the Windows logon; restore only flags still matching the applied state and retain the record on failure. Check interrupted recovery even without in-memory intent. Service mutex claims now fail closed; explicit stop waits for exclusive ownership, then tries recorded native recovery with a deadline, including service-absent cases. If a legacy shell is running, refuse conflicting recovery while permitting no-op cleanup when no backup exists. New uninstall hook aborts on unsuccessful stop/restore. | Four backup/flag tests and seven actual-manager synthetic tests passed. Focused Windows-target typecheck of real taskbar, wallpaper, platform and extracted stop function passes with WindowsApi/application error shims; native shell operations were not executed. |
| af252c21 | Settings permission notifications previously overwrote unsaved local edits; in-flight acknowledgement could lose a newer reversal. Track actual edited permission keys, merge fresh server state, reconcile only acknowledged changes, keep new edits, handle filtered identities without endless retries. Recover serial settings/glass queues from failed work, and wait for pending latest settings on explicit close/restart. | Four permission-draft tests and two serial queue tests, plus production UI build and zero Svelte diagnostics. Live permission prompts and full-map concurrency remain to be validated. |
| fbce5964 | Enforce recovery guard before installer task removal in source policy tests. | 15 portable engineering/license/release/CI tests pass; NSIS and real install/uninstall interaction still need Windows. |

152 frontend tests pass (including React permission tests, now included in CI test glob); oxlint and production UI build pass. Focused native taskbar cross-check passes. Previous SDK and Rust utility tests remain valid; no changes to their source. This is not a full native Windows build or a verified installer.

## Windows acceptance
- Crash/kill service after replacing the Windows taskbar; same-logon restart, service stop and uninstall must restore the recorded flags and show taskbars. Change Windows auto-hide independently and confirm a different user's chosen state is not overwritten. Check corrupt/unwritable backup, disconnected monitor, logoff/reboot, Explorer restart, and legacy shell co-installation.
- Stop while recovery is in progress or shell is unresponsive. Installer must not proceed with failed recovery; success cannot be claimed without a current installer and Windows acceptance.
- While changing widget permission, trigger another permission event and quickly reverse the first change before acknowledgement. Confirm current user edits and unrelated grants are preserved. Simulate failing writes and close/restart.
- The full legacy permissions map API still has a small concurrent read/write window; an atomic compare-and-swap extension is a follow-up. Previous permission format remains compatible.

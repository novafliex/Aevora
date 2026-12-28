# Aevora cloud audit — round 12 (2026-12-27)

Continuation at edea7522. Scope: permission integrity, IPC failure handling and SDK/widget compatibility.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| ea6c3646 | Settings formerly read then replaced the whole permissions map, leaving a race in which an intervening decision could be lost. Add a settings-only compare-and-swap command using the permission lock to compare the complete expected map before persistence; maintain the legacy SDK command and persisted format. The React draft captures the expected baseline and retains pending edits on conflicts. An already recorded decision cannot be overwritten by a pending dialog; a denial from either source prevents that in-flight invocation from being granted. Regenerate five bundled widget assets from the updated SDK. | Six native pure permission tests, two extracted native IPC policy tests, five React permission-draft tests; SDK binding rebuild and 38 SDK tests passed. Live Tauri command dispatch and real dialogs still require Windows. |
| 0c3c611f | An exposed legacy icon-management IPC stub used todo!(), which could panic the native host. Keep the API signature but return an explicit unsupported-operation error. The implemented custom app icon commands are unchanged. | Source inspection and generated SDK build; exercise the unsupported call in Windows acceptance. |

The cloud frontend suite passed 153 tests; production UI build, typecheck and oxlint passed. No Windows installation, interaction, native memory or latency measurement was executed.

## Windows acceptance

- Open settings and trigger a permission request from an external widget; change a different key during the settings read/write gap. A stale snapshot must be rejected without overwriting any decision. Retry with updated state and confirm only intended edits are persisted.
- While a prompt is open, deny the same permission in settings and click Yes in the old prompt. The invocation must fail and the denial must remain in the store. Confirm ordinary prompt behavior, uninstalled-widget filtering and settings-only command enforcement.
- Invoke the legacy unsupported icon command from the bundled context; verify explicit error, no application crash, and normal custom icon workflow.
- Verify all five rebuilt bundled widgets and existing permission/configuration migration with a newly built Windows package.

Next focus: serializing native settings mutations and disk publication, including the desktop editor, resource activation and icon-pack update paths; evaluate failure handling in the split settings files. Do not move or overwrite user data.

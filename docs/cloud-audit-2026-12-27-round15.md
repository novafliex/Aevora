# Aevora cloud audit — round 15 (2026-12-27)

Continuation at bbf6f579. Scope: settings merge integrity and concurrent draft editing.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 2cb19481 | A stale full settings map from the React editor could overwrite unrelated native settings changes even after native writers were serialized. Add a settings-only IPC using expected, desired and current settings under the existing write gate. Merge object keys independently, treat arrays and scalar values as atomic, reject same-field conflicting edits, sanitize the merged result, publish only after successful persistence, and return the authoritative committed snapshot. Preserve the legacy IPC and on-disk format. | Actual seelen-core 42 Rust tests passed (four new merge cases); two extracted IPC access policy tests passed; Windows x64 core test target check and focused native merge-handler typecheck passed with application effects stubbed. |
| 820fffdb | Separate the real server baseline from the display baseline containing automatically inserted monitor defaults. Project only intended local edits, rebase edits made while a save was pending onto the refreshed authoritative settings, and ask for an explicit choice when same-field conflicts occur. Preserve local drafts until they are saved or the user explicitly reloads. Rebuild generated SDK and five tracked widget bundles. | Five new draft projection/rebase tests. 160 frontend and 38 SDK tests passed, typecheck, oxlint and production UI build passed. |

No Windows runtime interaction, installer validation, or resource measurement was performed. A previous full Windows-target dependency build timed out; this round's core and focused typechecks do not establish that the full Windows application builds.

## Windows acceptance

- In settings, edit one widget's configuration while the desktop editor/native IPC toggles an unrelated widget or another field. Both changes must persist, and the refreshed UI must show the actual combined result.
- Edit the same setting differently in two windows. The stale edit must be rejected without further persistence, and the user should be offered an explicit choice to keep their own edits or reload the saved state. Check both options and an unavailable refresh.
- Edit again during a slow save, including reversing a previous value; the latest explicit local edit must remain pending and be persisted next.
- Connect a new monitor, then save an unrelated setting; synthetic default monitor configuration must not be written unless the user edits it. Confirm legacy profile import, existing arrays and resource IDs, and that external widgets cannot call the new settings-only command.
- Check automatic close/restart behavior, native reconciliation, and the newly built installer under real Windows.

Next: coalesce widget reconciliation and debug status snapshot requests, avoiding a new native thread and repeated priority pod scan on every settings or monitor event while retaining lazy activation and desktop/game-mode behavior.

# Aevora cloud audit — round 13 (2026-12-27)

Continuation at 57c18bf5. Scope: native settings writer ordering, split-file save integrity and compatibility.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 5e988dd2 | Runtime settings writers (settings IPC, desktop editor, resource activation, custom icon pack activation, backup restore, and wallpaper resource watcher) previously updated a shared ArcSwap snapshot separately from persistence. Writers could persist in a different order, publish a failed save or trigger side effects inside retried RCU closures. Serialize runtime updates on one gate; read the current state inside it, stage the candidate, persist before publishing and emit/reconcile after publication. Keep watcher sanitization memory-only and retain the startup-only initialization RCU. | Three actual transaction helper tests passed (disk error, no-op, concurrent partial edits). The extracted settings integration method typechecks for Windows x64 against the actual core crate with stub application effects/state container. |
| 61931e12 | Split settings files were serialized and replaced individually; a later failure could leave earlier primaries changed. Serialize all files first, stage and sync unique temporary files and valid last-good backups, then replace. On ordinary late replacement failure, roll back earlier primaries; keep a recovery copy and report an explicit error if rollback fails. Same-process loads share the file gate. Existing main/shortcuts/by-app names, legacy inline configuration, and .last-good names remain compatible. | Actual seelen-core Rust unit tests: 38 passed, including five filesystem/format tests. Windows x64 target check with tests passed (not executed on Windows). |

Rebuilt SDK and all five widget bundles; generated widget assets are unchanged. Frontend 153/153 and SDK 38/38 pass; typecheck, oxlint and production UI build pass.

The transaction is **not** a cross-process or crash-atomic journal: power loss or process kill between the individual renames still requires recovery and real Windows acceptance. The runtime settings gate prevents native partial-edit races, but an older complete settings map from the UI can still overwrite a newer unrelated change; a compare-and-swap or targeted patch extension remains a follow-up.

## Windows acceptance

- Simultaneously change settings and disable a desktop widget or activate a resource. Verify unrelated native edits persist. Fail a write by making a sidecar unwritable; verify displayed state is not published as saved, previous primary files recover, and the error is actionable.
- Existing profiles with inline and split settings, old shortcut maps, by-app YAML, valid/corrupt .last-good files and read-only profiles must retain compatibility. Check interrupted writes at each rename; inspect recovery copies on rollback failure.
- Verify live shortcuts, native taskbar behavior, widget reconciliation, resource activation and wallpaper sanitization after a settings write; test settings UI with concurrent native edits.
- Actual Windows installation, interaction, runtime process-tree memory and CPU remain unverified.

Next: user custom icon pack metadata currently writes directly and removes an old icon before successfully saving its replacement; preserve existing metadata and files on failure, serialize edits and constrain safe cleanup. Also close the outstanding stale full settings-map gap.

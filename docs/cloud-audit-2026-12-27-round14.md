# Aevora cloud audit — round 14 (2026-12-27)

Continuation at 1191bcca. Scope: custom icon pack integrity, icon editor lifecycle and error handling.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 5a5ea0bb | Custom icon replacement/deletion previously deleted the existing file before decoding the replacement or saving metadata; corrupt packs silently fell back to a default, and concurrent edits could overwrite the pack. Validate complete PNG input with encoded-size and dimension bounds, offload decode, serialize writes, preserve existing metadata type and identity, commit the new image before atomically committing new metadata, and retire old assets only after reloading the pack. Cleanup accepts only owned direct hexadecimal PNG names, refuses links/reparse paths, and preserves references in base/light/dark/mask, remote and missing icons. | Eleven tests in a focused harness using the actual custom icon Rust source, seelen-core, PNG decoder and filesystem (application resource and state effects are stubbed). Windows x64 focused typecheck passes; no Windows filesystem or GUI execution. |
| 503ba13a | Image selections previously leaked blob URLs, allowed stale fetch/image callbacks to overwrite a newer entry, and could hide a different icon editor when an older save completed. Make each fetch/decode cancellable and latest-wins, release owned object URLs on completion/replacement/unmount, use a submission gate independent of entry resets, show errors without closing the editor and retain the existing visual layout. | Two new portable lifecycle tests; complete frontend suite 155 tests passed. |

Typecheck, oxlint and production UI build passed. A bounded 180-second full Windows-target application check was attempted; it timed out while compiling dependencies (exit 124), so the full native app build is not verified.

The new image plus metadata operation is designed so ordinary failures do not delete existing data. An interruption can leave an orphan newly created asset, but the previous metadata/image stay valid until the metadata replacement completes. Cleanup is deliberately conservative.

## Windows acceptance

- Replace and delete a custom icon, then reopen the editor, Dock and settings; verify the correct image and other entries remain. Repeat with malformed Base64/PNG, read-only pack, invalid metadata, and an incompatible pack identity. New errors must be visible without closing the editor.
- Open one icon and immediately switch to another while image loading or saving; old callbacks must not change or hide the newer editor. Select/reset images repeatedly; verify the process tree does not accumulate image resources.
- Check a pack where two entries share the same image or use light/dark/mask alternatives. Removing one entry must not delete another entry's image. Check Windows path aliases and reparse points with test fixtures, not the user's real data.
- Rebuild a new Windows package before actual GUI verification and measure resource use on Windows. Cloud Linux testing cannot establish Windows runtime behavior.

Next: prevent stale complete settings maps from overwriting concurrent unrelated changes; preserve compatibility for the legacy IPC and preserve newer user edits during saves.

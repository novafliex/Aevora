# Aevora cloud audit — round 10 (2026-12-27)

Continuation at f8612400. Focus: write ordering and configuration recovery, file search indexing, native thread count, and layout durability. Existing control-center layout and search features are preserved.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 4e0810b5 | Rapid control-center edits issued independent async writes; older completion could replace the new layout. Read/parse errors also silently switched to writable defaults. Serialize latest snapshots, preserve unreadable/unsupported-version storage and extension fields, distinguish missing data, show errors and retry. | Four pure model/queue tests pass. |
| a045b559 | Native preview manager reserved a persistent debounce thread per registered HWND. Use existing Tokio timers and the bounded capture worker instead; restored-window delays also use async timing. | Removes one persistent OS thread per registered window at code level. Actual Windows thread count remains unmeasured. |
| b0f0daeb | Folder index case variants escaped pruning, a matching root name could be pruned, unordered unchanged results were repeatedly broadcast, and launcher performed unused diagnostic scanning/writes. Normalize ignored names, retain requested root, sort/deduplicate and skip unchanged copies, deduplicate overlapping folder references, remove debug work. | Synthetic folder fixture and UI path deduplication test pass. No personal folders were scanned. |
| 7c3cf784 | Pending virtual desktop and tiling state could be lost at orderly exit. Serialize writes before snapshots and flush requested state without starting unused managers. | Two pure gate tests pass. |
| 360fb91a, 750d0117 | Native debounce accumulated an unbounded queue during slow callbacks, and a panic could kill later scheduling. Coalesce to latest pending value, retain trailing/explicit flush, and recover from failed callbacks. | Actual slu-utils 9 tests pass, including 10,000 calls during a blocked callback. Windows-target cargo check for slu-utils all targets passes. |

146 frontend tests pass; SDK 38 tests from the previous unchanged SDK run. Zero Svelte errors/warnings, oxlint and production UI build pass. Focused native folder and save-gate tests pass. Full native application build and real Windows process measurements remain pending.

## Windows acceptance
- Rapidly edit Quick Settings and reopen or restart; simulate unreadable or future configuration, verify retry/error and original file preservation.
- Open and close previews with many apps, measure full process tree and thread count on a real Windows computer.
- Use overlapping/redirected known folders, duplicate names, case-varied build directories and burst modifications. Verify original path references and search.
- Save and quit within two seconds of a workspace/tiling edit; restart within the same logon session and check saved state.

# Aevora cloud audit — round 6 (2026-12-27)

Continuation at `41c399f6`. Focus: layout persistence and accurate monitor/workspace visibility. Prior user-facing design and file format remain unchanged.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| `e2d8e31d` | Optional desktop widget positions applied the virtual screen's horizontal work-area origin but not its vertical origin. This could clamp all cards to the upper edge or put them incorrectly when screens were stacked. Apply both origins consistently and regenerate all five checked-in widget bundles. | Existing viewport bounds tests plus regression with negative and positive work-area origins and DPR 1, 1.25, 1.5; optional packaged widget completeness test. |
| `f796f1e9` | Generic saved widget frame parsing accepted invalid numbers and treated missing stored size as zero. Validate coordinates and extents, retain current native size for missing/invalid saved dimensions, preserve negative and zero coordinates, and skip invalid/overflowed rectangles. Regenerate affected bundles from the updated SDK. | Three new saved-frame tests; SDK build and 38 JS SDK tests pass. |
| `27e3a61e` | Dock top/fullscreen and overlap detection used windows from inactive virtual desktops even while app icon visibility is independently configurable. Filter actual visible, non-minimized windows on the Dock monitor, including pinned windows; select most recent active window linearly rather than sorting the whole list. | Existing Dock workspace tests plus new regression: an inactive fullscreen window cannot hide the active workspace Dock; pinned fullscreen remains eligible. |

## Pending Windows validation
- With a secondary monitor physically above/below the primary, test widget placement and user overrides at equal and mixed DPI, with the taskbar at different edges. Browser-reported work-area coordinates are not a complete substitute for native mixed-DPI work areas.
- Restore a widget with valid saved negative coordinates, missing size fields, malformed localStorage, and a disconnected monitor; verify it mounts at usable size without data migration or overwriting saved configuration unexpectedly.
- Put a fullscreen app on an inactive virtual desktop and switch to a windowed workspace, with Dock temporal items set to All and OnMonitor. Verify Dock visibility and wallpaper/color state are correct on both monitors. Verify active fullscreen, pinned fullscreen, shell/start menu and workspace switch interactions.
- Native clock migration uses global logical rectangle conversion at creation and ignores zone monitor metadata in ClockSpec. This remains a mixed-DPI/monitor migration risk requiring a coordinate compatibility design and native validation; no speculative format migration or new readiness claim in this round.

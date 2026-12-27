# Aevora cloud audit — round 3 (2026-12-27)

Continuation of round 2 at `0bb71dd2`. Runtime changes are limited to existing Dock application activation and shortcut identity logic. Visual layout, settings formats and user profile contents are unchanged. Linux cloud only; no access to the owner's Windows computer.

## Dock findings repaired

- A tray-only application's first click could find multiple matching tray icons, reveal no hidden windows, and return without taking action while retaining the 15-second startup lock. A later click with a single unambiguous icon was suppressed. Reproduced before change. Clear the lock when no action happened so that a later fresh snapshot can activate the correct icon. Never start a duplicate process or guess between multiple tray icons.
- Hidden-window reveal used the pinned launcher executable even when all observed tray icons belonged to a different, unambiguous executable. Reproduced before change. Prefer the unique observed owner path; retain conservative behavior if owners differ.
- Expired launch-lock entries were retained indefinitely in a growing map; prune expired entries on subsequent clicks, without a timer or background polling. Select the most recent window with a linear pass, preserving the first item in a tie. No measured memory/CPU claim.
- Window matching, tray matching and item reconciliation had separate initial Start Menu snapshots that never refreshed, despite the server already emitting changes. Share one cache and one subscription; subscribe before initial fetch and let a newer event win over a late initial response. No new polling or repeated scans. A synthetic concurrent startup test verifies a single fetch and updates to both observers.

All fixes are in `093d37a3`. Two targeted regressions failed before code changes; the final Dock suite passed 15/15. Full frontend suite 109/109. Type-check (0 errors, 0 warnings), oxlint and production UI build passed. No dependency or lockfile changes.

## Windows acceptance checklist (not executed)

1. With WeChat closed, click its pinned icon repeatedly while booting: one process should start. With login window already present, click should activate it. After login and minimization to tray, click should reveal the known window or use one unambiguous tray icon; never open another login instance. Verify ambiguous tray icons becoming unambiguous allow immediate retry.
2. UU Remote: launch from its installed shortcut; when its interface process is created, group/activate its existing window rather than launching a second window. Test a distinct application sharing a similar executable name remains separate.
3. QQ Music: existing tray-only instance activates; no duplicate launch; media capsule and lyrics continue to reflect the intended session. Verify no desktop-only/fullscreen behavior changes.
4. Install a new application shortcut, modify its target, and remove it while Dock is running. Ensure Dock pin/running grouping and window matching update without restarting Aevora. Verify normal pinned apps and unrelated items retain order and identity.
5. Repeat multi-window activation with minimized windows, multiple monitors and rapid clicks. Check process trees and resource counters using the sampler from round 1. A functional improvement in synthetic tests does not establish real-device performance or release readiness.

# Round 22 — Wallpaper collection rotation and queue bounds

P1/P2 scope: the wallpaper rotation cache previously retained deleted collection IDs and the manual command queue was unbounded. After editing a collection, the previous index could remain outside the current list, and random selection could select the currently displayed wallpaper because it compared with the raw stale index instead of the displayed normalized index.

Now normalize against current length, preserve wrap-around, sample uniformly from every other position (no retry loop), remove obsolete collection indices on settings changes, and use a 64-command bounded, nonblocking FIFO for manual changes. Accepted clicks retain order; excess clicks are rejected with a warning rather than queued indefinitely. A closed receiver exits instead of looping. No changes to the wallpaper design, storage format, or public command names.

Four focused portable tests use the actual rotation and bounded FIFO module: shrink/previous+overflow edge, empty/single list, exhaustive other-position mapping for lengths 2–29, queue saturation/order/recovery. Actual Windows wallpaper switching, slideshow timing, concurrent settings and native mirror behavior remain unverified; the existing real-machine checklist applies. No performance measurement or full Windows build claimed.


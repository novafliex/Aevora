import { type VirtualDesktops, WegTemporalItemsVisibility, type WindowIdentity } from "@seelen-ui/lib/types";
import { windowsOnActiveWorkspaces } from "libs/ui/svelte/utils/workspaceFilter.ts";

/** Windows that belong to a dock placed on `monitorId`, honoring the temporal items visibility setting. */
export function selectDockWindows<W extends { id: WindowIdentity; monitor: string }>(
  windows: W[],
  visibility: WegTemporalItemsVisibility,
  monitorId: string | null | undefined,
  virtualDesktops: VirtualDesktops,
): W[] {
  switch (visibility) {
    case WegTemporalItemsVisibility.OnMonitor:
      return windows.filter((w) => w.monitor === monitorId);
    case WegTemporalItemsVisibility.OnWorkspace:
      // only the active workspace of the dock's own monitor
      return windowsOnActiveWorkspaces(
        windows.filter((w) => w.monitor === monitorId),
        virtualDesktops,
      );
    default:
      return windows;
  }
}

/** Occlusion is about actual on-screen windows, not which app icons the user
 * has chosen to show across monitors/workspaces. */
export function visibleDockWindows<W extends { id: WindowIdentity; monitor: string; isIconic: boolean }>(
  windows: W[],
  monitorId: string | null | undefined,
  virtualDesktops: VirtualDesktops,
): W[] {
  return windowsOnActiveWorkspaces(
    windows.filter((window) => window.monitor === monitorId && !window.isIconic),
    virtualDesktops,
  );
}

export function mostRecentForeground<W extends { lastForegroundAt: number }>(windows: W[]): W | undefined {
  let recent: W | undefined;
  for (const window of windows) {
    if (!recent || window.lastForegroundAt > recent.lastForegroundAt) recent = window;
  }
  return recent;
}

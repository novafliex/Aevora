import type { MonitorId, UserAppWindow } from "@seelen-ui/lib/types";

/** Keep the first window in input order when foreground timestamps tie. */
export function selectForegroundWindows(windows: readonly UserAppWindow[], monitorId: MonitorId | null) {
  let top: UserAppWindow | undefined;
  let maximized: UserAppWindow | undefined;
  for (const win of windows) {
    if (win.isIconic || win.monitor !== monitorId) continue;
    if (!top || win.lastForegroundAt > top.lastForegroundAt) top = win;
    if (win.isZoomed && (!maximized || win.lastForegroundAt > maximized.lastForegroundAt)) maximized = win;
  }
  return { top, maximized };
}

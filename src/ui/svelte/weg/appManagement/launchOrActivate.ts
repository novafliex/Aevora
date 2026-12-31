import { invoke, SeelenCommand } from "@seelen-ui/lib";
import type { SysTrayIcon, UserAppWindow, WidgetId } from "@seelen-ui/lib/types";
import { SystrayIconAction } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";
import { launchItem } from "./launch.ts";
import { executableOfItem, isChromeExecutable } from "./appIdentity.ts";

/**
 * LaunchOrActivate: the single entry used by every dock item.
 *
 *   windows available -> activate the most recently used one (restoring it if minimized).
 *   no window        -> launch the application, unless a launch is already pending.
 *
 * A launch stays pending until one of its windows shows up or `LAUNCH_LOCK_MS` elapses, so
 * clicking again while the application is starting never starts a second instance.
 */

/** Slow applications can take a while to show their first window. */
export const LAUNCH_LOCK_MS = 15_000;

const pendingLaunches = new Map<string, number>();

export function isLaunchPending(item: AppOrFileWegItem, now = Date.now()): boolean {
  const expires = pendingLaunches.get(item.id);
  if (expires === undefined) return false;
  if (expires <= now) {
    pendingLaunches.delete(item.id);
    return false;
  }
  return true;
}

function pruneExpiredLaunches(now: number): void {
  // A click already wakes the renderer; no permanent timer is needed to
  // discard abandoned launches after their deadline.
  for (const [id, expires] of pendingLaunches) {
    if (expires <= now) pendingLaunches.delete(id);
  }
}

export function mostRecentWindow(windows: readonly UserAppWindow[]): UserAppWindow | undefined {
  let recent: UserAppWindow | undefined;
  for (const window of windows) {
    if (!recent || window.lastForegroundAt > recent.lastForegroundAt) recent = window;
  }
  return recent;
}

/** Brings a window to the front, restoring it first when needed. */
export function activateWindow(window: UserAppWindow): Promise<void> {
  return invoke(SeelenCommand.WegToggleWindowState, { id: window.id, wasFocused: false });
}

function isAevora(item: AppOrFileWegItem, icons: readonly SysTrayIcon[]) {
  const executable = executableOfItem(item) || icons[0]?.executablePath?.toLowerCase().replaceAll("\\", "/");
  return executable?.split("/").at(-1) === "aevora.exe";
}

export function openAevoraMenu(item: AppOrFileWegItem, icons: readonly SysTrayIcon[]) {
  const icon = icons[0];
  if (!icon || icons.length !== 1 || !isAevora(item, icons)) return false;
  invoke(SeelenCommand.SendSystemTrayIconAction, {
    id: icon.sessionId, action: SystrayIconAction.RightClick,
  }).catch(console.error);
  return true;
}

export async function launchOrActivate(
  item: AppOrFileWegItem,
  windows: readonly UserAppWindow[],
  trayIcons: readonly SysTrayIcon[] = [],
) {
  if (isAevora(item, trayIcons)) {
    await invoke(SeelenCommand.TriggerWidget, { payload: { id: "@seelen/settings" as WidgetId } });
    return;
  }
  const now = Date.now();
  pruneExpiredLaunches(now);
  const window = mostRecentWindow(windows);
  if (window) {
    pendingLaunches.delete(item.id);
    await activateWindow(window);
    return;
  }

  if (isLaunchPending(item, now)) return;
  pendingLaunches.set(item.id, now + LAUNCH_LOCK_MS);

  // Alive in the system tray (WeChat, QQ Music...): ask the application to show the window it
  // is hiding instead of starting it again, most apps ignore a second start.
  if (trayIcons.length && !isChromeExecutable(executableOfItem(item)) &&
    !trayIcons.some(icon => isChromeExecutable(icon.executablePath ?? ""))) {
    try {
      const trayExecutables = new Set(trayIcons.map((icon) =>
        (icon.executablePath ?? "").trim().toLowerCase().replaceAll("\\", "/")
      ).filter(Boolean));
      // A launcher can have a different executable than the resident tray app.
      // Use the actual owner if all matching icons point to one executable.
      const executable = trayExecutables.size === 1 ? [...trayExecutables][0]! : executableOfItem(item);
      const revealed = executable
        ? await invoke(SeelenCommand.WegRevealHiddenWindows, { exe: executable })
        : 0;
      if (revealed > 0) return;
      // A tray icon is the application's own activation endpoint, including on a cold shell start.
      // Only send a left click when a single matching icon identifies the target unambiguously.
      if (trayIcons.length === 1) {
        await invoke(SeelenCommand.SendSystemTrayIconAction, {
          id: trayIcons[0]!.sessionId,
          action: SystrayIconAction.LeftClick,
        });
        return;
      }
      // No window was revealed and the tray target was ambiguous: no launch
      // happened. Let the next click use the newly updated tray snapshot.
      pendingLaunches.delete(item.id);
      return;
    } catch (error) {
      console.error("Failed to reveal the hidden windows of " + item.displayName, error);
      pendingLaunches.delete(item.id);
      return;
    }
  }

  try {
    await launchItem(item, false);
  } catch (error) {
    pendingLaunches.delete(item.id);
    throw error;
  }
}

/** Applications known to open a new window when started again. */
const MULTI_WINDOW_EXECUTABLES = new Set([
  "chrome.exe",
  "msedge.exe",
  "firefox.exe",
  "brave.exe",
  "opera.exe",
  "vivaldi.exe",
  "explorer.exe",
  "windowsterminal.exe",
  "code.exe",
  "notepad.exe",
  "cmd.exe",
  "powershell.exe",
  "chatgpt.exe",
]);

/** New windows are only offered for applications known to support them. */
export function supportsNewWindow(item: AppOrFileWegItem): boolean {
  const executable = (item.relaunch?.command || item.path || "").trim().toLowerCase();
  if (!executable.endsWith(".exe")) return false;
  return MULTI_WINDOW_EXECUTABLES.has(executable.split(/[\\/]/).at(-1) || "");
}

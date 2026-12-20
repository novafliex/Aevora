import { invoke, SeelenCommand } from "@seelen-ui/lib";
import type { SysTrayIcon, UserAppWindow } from "@seelen-ui/lib/types";
import { SystrayIconAction } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";
import { launchItem } from "./launch.ts";
import { executableOfItem } from "./appIdentity.ts";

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
  return (pendingLaunches.get(item.id) ?? 0) > now;
}

export function mostRecentWindow(windows: readonly UserAppWindow[]): UserAppWindow | undefined {
  return windows.toSorted((a, b) => b.lastForegroundAt - a.lastForegroundAt)[0];
}

/** Brings a window to the front, restoring it first when needed. */
export function activateWindow(window: UserAppWindow): Promise<void> {
  return invoke(SeelenCommand.WegToggleWindowState, { id: window.id, wasFocused: false });
}

export async function launchOrActivate(
  item: AppOrFileWegItem,
  windows: readonly UserAppWindow[],
  trayIcons: readonly SysTrayIcon[] = [],
) {
  const window = mostRecentWindow(windows);
  if (window) {
    pendingLaunches.delete(item.id);
    await activateWindow(window);
    return;
  }

  if (isLaunchPending(item)) return;
  pendingLaunches.set(item.id, Date.now() + LAUNCH_LOCK_MS);

  // Alive in the system tray (WeChat, QQ Music...): ask the application to show the window it
  // is hiding instead of starting it again, most apps ignore a second start.
  if (trayIcons.length) {
    try {
      const executable = executableOfItem(item) || trayIcons[0]!.executablePath;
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
      }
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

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
/**
 * Short-interval tray-click retry cadence for tray-resident applications.
 * Tray residency short-circuits native cold launch: only when the tray icon is
 * gone (owner exited / icon invalid) may a native launch happen.
 */
export const TRAY_RETRY_MS = 350;
const TRAY_RETRY_ROUNDS = 2;

const pendingLaunches = new Map<string, number>();
const trayActivations = new Map<string, Promise<void>>();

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

/** Pick one tray owner only when icon metadata clearly identifies it. */
function selectTrayIcon(item: AppOrFileWegItem, trayIcons: readonly SysTrayIcon[]): SysTrayIcon | undefined {
  const visible = trayIcons.filter((icon) => icon.isVisible !== false);
  const pool = visible.length ? visible : trayIcons;
  if (pool.length === 1) return pool[0];

  const executable = executableOfItem(item);
  const exact = executable
    ? pool.filter((icon) => (icon.executablePath ?? "").trim().toLowerCase().replaceAll("\\", "/") === executable)
    : pool;
  const candidates = exact.length ? exact : pool;
  const label = item.displayName.trim().toLowerCase();
  const scored = candidates.map((icon) => ({
    icon,
    score: (icon.isPromoted ? 2 : 0) + (label && icon.tooltip?.trim().toLowerCase() === label ? 1 : 0),
  }));
  scored.sort((a, b) => b.score - a.score);
  if (scored.length > 1 && scored[0]!.score === scored[1]!.score) return undefined;
  return scored[0]?.icon;
}

/** Coalesce concurrent tray activations of the same app so rapid clicks stay ordered. */
async function activateThroughTray(
  item: AppOrFileWegItem,
  trayIcons: readonly SysTrayIcon[],
): Promise<void> {
  const inFlight = trayActivations.get(item.id);
  if (inFlight) {
    await inFlight;
    return;
  }

  const attempt = (async () => {
    const trayExecutables = new Set(
      trayIcons
        .map((icon) => (icon.executablePath ?? "").trim().toLowerCase().replaceAll("\\", "/"))
        .filter(Boolean),
    );
    // A launcher can have a different executable than the resident tray app.
    // Use the actual owner if all matching icons point to one executable.
    const executable = trayExecutables.size === 1 ? [...trayExecutables][0]! : executableOfItem(item);
    const reveal = async () =>
      executable
        ? await invoke(SeelenCommand.WegRevealHiddenWindows, { exe: executable })
        : 0;
    if ((await reveal()) > 0) return;

    // A tray icon is the application's own activation endpoint, including on a cold shell start.
    // Only send a left click when icon metadata identifies a single unambiguous owner.
    const icon = selectTrayIcon(item, trayIcons);
    if (!icon) return;
    const click = () =>
      invoke(SeelenCommand.SendSystemTrayIconAction, {
        id: icon.sessionId,
        action: SystrayIconAction.LeftClick,
      });
    await click();
    // On timeout (no revealed window), retry the tray click at a short bounded
    // interval rather than cold-launching a second instance or login window.
    for (let round = 0; round < TRAY_RETRY_ROUNDS; round++) {
      await new Promise((resolve) => setTimeout(resolve, TRAY_RETRY_MS));
      await click();
    }
  })();

  trayActivations.set(item.id, attempt);
  try {
    await attempt;
  } finally {
    trayActivations.delete(item.id);
  }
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

  // Tray residency short-circuit (WeChat, QQ Music, Codex...): matched tray icon
  // owner, seen hidden window handle, or same-app main process all land here.
  // Never cold-launch while a tray icon is alive, to prevent duplicate instances
  // and extra login windows.
  if (
    trayIcons.length
    && !isChromeExecutable(executableOfItem(item))
    && !trayIcons.some((icon) => isChromeExecutable(icon.executablePath ?? ""))
  ) {
    try {
      await activateThroughTray(item, trayIcons);
    } catch (error) {
      console.error("Failed to reveal the hidden windows of " + item.displayName, error);
    }
    return;
  }

  // Native cold launch is only reached after tray residency is clearly absent
  // (no windows and no live tray owner in the current snapshot).
  pendingLaunches.set(item.id, Date.now() + LAUNCH_LOCK_MS);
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

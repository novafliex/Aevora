import { invoke, SeelenCommand } from "@seelen-ui/lib";
import type { SysTrayIcon, UserAppWindow, WidgetId } from "@seelen-ui/lib/types";
import { SystrayIconAction } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";
import { launchItem } from "./launch.ts";
import {
  type StartMenuIndex,
  executableOfItem,
  isWindowOfItem,
  usesShellLaunch,
} from "./appIdentity.ts";

/** Slow applications can take a while to show their first window. */
export const LAUNCH_LOCK_MS = 15_000;
/** Debounce a posted reveal/left click. Expiry permits another probe, never a launch. */
export const TRAY_SETTLE_MS = 400;

type TrayOwner = [path: string, window: string | null];
type ActivationDecision =
  | { kind: "visible"; id: string }
  | { kind: "revealed"; id: string }
  | { kind: "tray"; icons: SysTrayIcon[] }
  | { kind: "resident"; pid: number; id?: string | null }
  | { kind: "unknown" }
  | { kind: "absent" };

interface Decision {
  branch: string;
  id: string | null;
  pid: number | null;
  exe: string | null;
  fallbackBlocked: boolean;
  nativeLaunch: boolean;
}

interface PendingLaunch {
  expires: number;
  item: AppOrFileWegItem;
}

const pendingLaunches = new Map<string, PendingLaunch>();
const settling = new Map<string, { until: number; id: string | null }>();
const operations = new Map<string, Promise<void>>();
const trayActivations = new Map<string, Promise<TrayAttempt>>();
// A launcher and the app can have different paths. Keep the last owner across
// missing tray snapshots without retaining removed temporary Dock items.
const lastOwners = new WeakMap<AppOrFileWegItem, TrayOwner[]>();

interface TrayAttempt {
  icon?: SysTrayIcon;
  revealed: boolean;
}

const normalizedPath = (path?: string | null) => (path ?? "").trim().toLowerCase().replaceAll("\\", "/");

export function isLaunchPending(item: AppOrFileWegItem, now = Date.now()): boolean {
  const pending = pendingLaunches.get(item.id);
  if (!pending) return false;
  if (pending.expires <= now) {
    pendingLaunches.delete(item.id);
    return false;
  }
  return true;
}

/** Clear a cold-launch lock as soon as the app reports a window, so closing
 * that window quickly never suppresses the next launch for the full timeout. */
export function observeDockWindows(
  windows: readonly UserAppWindow[],
  startMenu?: StartMenuIndex,
): void {
  if (!pendingLaunches.size || !windows.length) return;
  for (const [id, pending] of pendingLaunches) {
    if (windows.some((window) => isWindowOfItem(pending.item, window, startMenu))) {
      pendingLaunches.delete(id);
    }
  }
}

function pruneExpired(now: number): void {
  // No background timers: each click sweeps both maps, including removed Dock items.
  for (const [id, pending] of pendingLaunches) {
    if (pending.expires <= now) pendingLaunches.delete(id);
  }
  for (const [id, attempt] of settling) {
    if (attempt.until <= now) settling.delete(id);
  }
}

function parseWindowIdentity(value?: string | null): { hwnd: string | null; pid: number | null } {
  if (!value) return { hwnd: null, pid: null };
  const parts = value.split("_");
  const handle = parts[0];
  const pid = parts.length >= 2 ? Number.parseInt(parts[1]!, 16) : Number.NaN;
  return {
    hwnd: handle && /^[0-9a-f]+$/i.test(handle) ? `0x${handle.toLowerCase()}` : null,
    pid: Number.isFinite(pid) && pid > 0 ? pid : null,
  };
}

function trayOwners(icons: readonly SysTrayIcon[]): TrayOwner[] {
  return icons
    .map((icon): TrayOwner => [normalizedPath(icon.executablePath), icon.windowHandle ?? null])
    .filter(([path]) => Boolean(path));
}

function mergeOwners(previous: readonly TrayOwner[], current: readonly TrayOwner[]): TrayOwner[] {
  const seen = new Set<string>();
  const result: TrayOwner[] = [];
  for (const owner of [...current, ...previous]) {
    const key = `${owner[0]}\0${owner[1] ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(owner);
  }
  return result;
}

function basename(path?: string | null): string | null {
  const name = normalizedPath(path).split("/").at(-1);
  return name || null;
}

function logDecision(
  item: AppOrFileWegItem,
  trayIcons: readonly SysTrayIcon[],
  startedAt: number,
  decision: Decision,
): void {
  const pid = decision.pid ?? 0;
  const hwnd = decision.id ? parseWindowIdentity(decision.id).hwnd : null;
  const effectivePid = pid > 0 ? pid : decision.id ? parseWindowIdentity(decision.id).pid : null;
  const exe = basename(decision.exe || executableOfItem(item) || trayIcons.find((icon) => icon.executablePath)?.executablePath);
  console.info(
    "[dock.activation] "
      + JSON.stringify({
        appId: item.umid || item.id,
        exe,
        branch: decision.branch,
        pid: effectivePid,
        hwnd,
        fallbackBlocked: decision.fallbackBlocked,
        nativeLaunch: decision.nativeLaunch,
        elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
      }),
  );
}

export function mostRecentWindow(windows: readonly UserAppWindow[]): UserAppWindow | undefined {
  let recent: UserAppWindow | undefined;
  for (const window of windows) {
    if (!recent || window.lastForegroundAt > recent.lastForegroundAt) recent = window;
  }
  return recent;
}

/** Brings a window to the front, restoring it first when needed. */
export function activateWindow(window: Pick<UserAppWindow, "id">): Promise<void> {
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
): Promise<TrayAttempt> {
  const running = trayActivations.get(item.id);
  if (running) return running;

  const attempt = (async (): Promise<TrayAttempt> => {
    const trayExecutables = new Set(
      trayIcons
        .map((icon) => normalizedPath(icon.executablePath))
        .filter(Boolean),
    );
    // A launcher can have a different executable than the resident tray app.
    // Use the actual owner if all matching icons point to one executable.
    const executable = trayExecutables.size === 1 ? [...trayExecutables][0]! : executableOfItem(item);
    const revealed = executable
      ? await invoke(SeelenCommand.WegRevealHiddenWindows, { exe: executable })
      : 0;
    if (revealed > 0) return { revealed: true };

    // A tray icon is the application's own activation endpoint, including on a cold shell start.
    // Only send a left click when icon metadata identifies a single unambiguous owner.
    const icon = selectTrayIcon(item, trayIcons);
    if (icon) {
      await invoke(SeelenCommand.SendSystemTrayIconAction, {
        id: icon.sessionId,
        action: SystrayIconAction.LeftClick,
      });
    }
    return { icon, revealed: false };
  })();

  trayActivations.set(item.id, attempt);
  try {
    return await attempt;
  } finally {
    if (trayActivations.get(item.id) === attempt) trayActivations.delete(item.id);
  }
}

async function launchCold(
  item: AppOrFileWegItem,
  trayIcons: readonly SysTrayIcon[],
  startedAt: number,
  readNow: () => number,
): Promise<void> {
  if (isLaunchPending(item, readNow())) {
    logDecision(item, trayIcons, startedAt, {
      branch: "launch-pending",
      id: null,
      pid: null,
      exe: null,
      fallbackBlocked: true,
      nativeLaunch: false,
    });
    return;
  }
  const now = readNow();
  pendingLaunches.set(item.id, { expires: now + LAUNCH_LOCK_MS, item });
  settling.delete(item.id);
  logDecision(item, trayIcons, startedAt, {
    branch: "cold-launch",
    id: null,
    pid: null,
    exe: null,
    fallbackBlocked: false,
    nativeLaunch: true,
  });
  try {
    await launchItem(item, false);
  } catch (error) {
    pendingLaunches.delete(item.id);
    throw error;
  }
}

export function launchOrActivate(
  item: AppOrFileWegItem,
  windows: readonly UserAppWindow[],
  trayIcons: readonly SysTrayIcon[] = [],
  readNow: () => number = () => Date.now(),
): Promise<void> {
  const startedAt = performance.now();
  const now = readNow();
  pruneExpired(now);

  if (isAevora(item, trayIcons)) {
    logDecision(item, trayIcons, startedAt, {
      branch: "aevora-settings",
      id: null,
      pid: null,
      exe: null,
      fallbackBlocked: false,
      nativeLaunch: false,
    });
    return invoke(SeelenCommand.TriggerWidget, { payload: { id: "@seelen/settings" as WidgetId } });
  }

  const running = operations.get(item.id);
  if (running) {
    logDecision(item, trayIcons, startedAt, {
      branch: "in-flight",
      id: null,
      pid: null,
      exe: null,
      fallbackBlocked: true,
      nativeLaunch: false,
    });
    return Promise.resolve();
  }

  const currentOwners = trayOwners(trayIcons);
  const previousOwners = lastOwners.get(item) ?? [];
  if (currentOwners.length) lastOwners.set(item, currentOwners);
  const owners = mergeOwners(previousOwners, currentOwners);

  // Chrome/Edge tray icons can be background assistants or another profile,
  // and Explorer's shell is not an activation endpoint for a pinned item.
  const shellTray = trayIcons.some((icon) => usesShellLaunch(icon.executablePath ?? ""));
  const shellEndpoint = usesShellLaunch(executableOfItem(item)) || shellTray;

  const operation = (async () => {
    const window = mostRecentWindow(windows);
    if (window) {
      pendingLaunches.delete(item.id);
      settling.delete(item.id);
      logDecision(item, trayIcons, startedAt, {
        branch: "activate-window",
        id: window.id,
        pid: window.process?.id ?? null,
        exe: window.process?.path ?? null,
        fallbackBlocked: false,
        nativeLaunch: false,
      });
      try {
        await activateWindow(window);
        return;
      } catch (error) {
        // The snapshot can carry a stale handle or a window that just closed. Never
        // treat that as success and never launch a duplicate shell app: reconcile with
        // the native state below so the real window (or its tray owner) is used instead.
        console.error("Failed to activate the window of " + item.displayName, error);
        logDecision(item, trayIcons, startedAt, {
          branch: "activate-failed",
          id: window.id,
          pid: window.process?.id ?? null,
          exe: window.process?.path ?? null,
          fallbackBlocked: true,
          nativeLaunch: false,
        });
        if (shellEndpoint) return;
      }
    }

    const attempt = settling.get(item.id);
    if (attempt && attempt.until > readNow()) {
      logDecision(item, trayIcons, startedAt, {
        branch: "settling",
        id: attempt.id,
        pid: null,
        exe: null,
        fallbackBlocked: true,
        nativeLaunch: false,
      });
      return;
    }

    if (shellEndpoint) {
      await launchCold(item, trayIcons, startedAt, readNow);
      return;
    }

    let decision: ActivationDecision;
    try {
      decision = (await invoke(SeelenCommand.WegResolveActivation, {
        item,
        tray: [...trayIcons],
        owners,
      })) as ActivationDecision;
    } catch (error) {
      console.error("Failed to verify residency for " + item.displayName, error);
      logDecision(item, trayIcons, startedAt, {
        branch: "resolve-failed",
        id: null,
        pid: null,
        exe: null,
        fallbackBlocked: true,
        nativeLaunch: false,
      });
      return;
    }

    switch (decision?.kind) {
      case "visible":
        pendingLaunches.delete(item.id);
        settling.delete(item.id);
        logDecision(item, trayIcons, startedAt, {
          branch: "activate-window",
          id: decision.id,
          pid: null,
          exe: null,
          fallbackBlocked: false,
          nativeLaunch: false,
        });
        try {
          await activateWindow({ id: decision.id });
        } catch (error) {
          console.error("Failed to activate the window of " + item.displayName, error);
          logDecision(item, trayIcons, startedAt, {
            branch: "activate-failed",
            id: decision.id,
            pid: null,
            exe: null,
            fallbackBlocked: true,
            nativeLaunch: false,
          });
        }
        return;
      case "revealed":
        pendingLaunches.delete(item.id);
        settling.set(item.id, { until: readNow() + TRAY_SETTLE_MS, id: decision.id });
        logDecision(item, trayIcons, startedAt, {
          branch: "reveal-hidden",
          id: decision.id,
          pid: null,
          exe: null,
          fallbackBlocked: true,
          nativeLaunch: false,
        });
        return;
      case "tray": {
        pendingLaunches.delete(item.id);
        const liveIcons = Array.isArray(decision.icons) ? decision.icons : [];
        if (!liveIcons.length) {
          settling.set(item.id, { until: readNow() + TRAY_SETTLE_MS, id: null });
          logDecision(item, trayIcons, startedAt, {
            branch: "residency-unknown",
            id: null,
            pid: null,
            exe: null,
            fallbackBlocked: true,
            nativeLaunch: false,
          });
          return;
        }
        let result: TrayAttempt | undefined;
        let failed = false;
        try {
          result = await activateThroughTray(item, liveIcons);
        } catch (error) {
          failed = true;
          console.error("Failed to reveal the hidden windows of " + item.displayName, error);
        }
        const owner = parseWindowIdentity(result?.icon?.windowHandle ?? null);
        settling.set(item.id, {
          until: readNow() + TRAY_SETTLE_MS,
          id: result?.icon?.windowHandle ?? null,
        });
        logDecision(item, trayIcons, startedAt, {
          branch: failed
            ? "tray-failed"
            : result?.revealed
              ? "reveal-hidden"
              : result?.icon
                ? "tray-left-click"
                : "tray-ambiguous",
          id: result?.icon?.windowHandle ?? null,
          pid: owner.pid,
          exe: result?.icon?.executablePath ?? liveIcons[0]?.executablePath ?? null,
          fallbackBlocked: true,
          nativeLaunch: false,
        });
        return;
      }
      case "resident":
        pendingLaunches.delete(item.id);
        settling.set(item.id, { until: readNow() + TRAY_SETTLE_MS, id: decision.id ?? null });
        logDecision(item, trayIcons, startedAt, {
          branch: "resident-blocked",
          id: decision.id ?? null,
          pid: decision.pid,
          exe: null,
          fallbackBlocked: true,
          nativeLaunch: false,
        });
        return;
      case "unknown":
        logDecision(item, trayIcons, startedAt, {
          branch: "residency-unknown",
          id: null,
          pid: null,
          exe: null,
          fallbackBlocked: true,
          nativeLaunch: false,
        });
        return;
      case "absent":
        lastOwners.delete(item);
        await launchCold(item, trayIcons, startedAt, readNow);
        return;
      default:
        logDecision(item, trayIcons, startedAt, {
          branch: "residency-unknown",
          id: null,
          pid: null,
          exe: null,
          fallbackBlocked: true,
          nativeLaunch: false,
        });
        return;
    }
  })();

  operations.set(item.id, operation);
  return operation.finally(() => {
    if (operations.get(item.id) === operation) operations.delete(item.id);
  });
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

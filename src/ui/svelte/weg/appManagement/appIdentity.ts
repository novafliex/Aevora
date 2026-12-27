import type { StartMenuItem, UserAppWindow } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

/**
 * AppIdentity: tells apart applications on the Dock.
 *
 * An application is identified by a set of keys, never by a single name:
 *   - `id:<AppUserModelId>`  the OS app id (Windows AUMID), shared by the pinned item and its windows.
 *   - `exe:<path>`           an executable that is known to produce the application windows.
 *
 * A dock item and a window belong to the same application when their key sets intersect.
 * Executable keys come from the item's relaunch command, from the item itself when it is an
 * executable, or from the target of its shortcut (resolved through the Start Menu).
 */

const normalized = (path?: string | null) => (path ?? "").trim().toLowerCase().replaceAll("\\", "/");

export function executableOfItem(item: AppOrFileWegItem): string {
  const command = normalized(item.relaunch?.command);
  if (command) return command;
  const path = normalized(item.path);
  return path.endsWith(".exe") ? path : "";
}

export function executableOfWindow(window: UserAppWindow): string {
  return normalized(window.process?.path) || normalized(window.relaunch?.command);
}

/**
 * AppAdapter: applications whose windows are created by an executable different from the one
 * that is launched (launcher or background service vs. user interface). Keyed by app id,
 * values are file names of the executables that own the application windows.
 */
const WINDOW_EXECUTABLE_ALIASES: Record<string, readonly string[]> = {
  // NetEase UU Remote: the shortcut launches GameViewer\\GameViewer.exe, the window is owned by GameViewer\\bin\\GameViewer.exe
  "netease.uuyc": ["gameviewer.exe"],
};

const fileName = (path: string) => normalized(path).split("/").at(-1) || "";

type StartMenuIndex = ReadonlyMap<string, ReadonlySet<string>>;
type StartMenuSource = StartMenuIndex | readonly StartMenuItem[];

/** Preserve every direct shortcut match, including multiple targets for one app id. */
export function indexStartMenu(entries: readonly StartMenuItem[]): StartMenuIndex {
  const index = new Map<string, Set<string>>();
  for (const entry of entries) {
    const id = entry.umid && `id:${entry.umid.toLowerCase()}`;
    const path = normalized(entry.path);
    const target = entry.target && `exe:${normalized(entry.target)}`;
    if (!id && !target) continue;

    for (const lookup of [id, path && `path:${path}`]) {
      if (!lookup) continue;
      let keys = index.get(lookup);
      if (!keys) {
        keys = new Set();
        index.set(lookup, keys);
      }
      if (target) keys.add(target);
      if (id) keys.add(id);
    }
  }
  return index;
}

const emptyMenu = indexStartMenu([]);

/** Keys of a dock item. Only the item's original id and path can resolve shortcuts. */
export function itemKeys(item: AppOrFileWegItem, startMenu: StartMenuSource = emptyMenu): Set<string> {
  const keys = new Set<string>();
  const id = item.umid?.toLowerCase();
  if (id) keys.add(`id:${id}`);
  const executable = executableOfItem(item);
  if (executable) keys.add(`exe:${executable}`);

  for (const alias of WINDOW_EXECUTABLE_ALIASES[id ?? ""] ?? []) {
    keys.add(`name:${alias}`);
  }

  const index = "get" in startMenu ? startMenu : indexStartMenu(startMenu);
  const path = normalized(item.path);
  if (id) for (const key of index.get(`id:${id}`) ?? []) keys.add(key);
  if (path) for (const key of index.get(`path:${path}`) ?? []) keys.add(key);
  return keys;
}

export function windowKeys(window: UserAppWindow): Set<string> {
  const keys = new Set<string>();
  if (window.umid) keys.add(`id:${window.umid.toLowerCase()}`);
  const executable = executableOfWindow(window);
  if (executable) {
    keys.add(`exe:${executable}`);
    keys.add(`name:${fileName(executable)}`);
  }
  return keys;
}

function intersects(a: Set<string>, b: Set<string>): boolean {
  for (const key of a) if (b.has(key)) return true;
  return false;
}

/**
 * Whether `window` belongs to the application of `item`.
 *
 * When both sides carry an app id they are the same application only if the ids are equal. This
 * keeps apart applications that share an executable (web apps and profiles running on the same
 * browser). As soon as one side has no app id, the executable decides. That is the case of apps
 * pinned as a plain executable whose windows report an id (e.g. WeChat), or whose windows report
 * none while the pinned item is a shortcut.
 */
export function isWindowOfItem(
  item: AppOrFileWegItem,
  window: UserAppWindow,
  startMenu: StartMenuSource = emptyMenu,
): boolean {
  if (item.umid && window.umid) {
    return item.umid.toLowerCase() === window.umid.toLowerCase();
  }

  // Different ids only when the window explicitly declared another application.
  if (!item.umid && window.umid && window.relaunch) {
    return false;
  }

  const itemExe = executableOfItem(item);
  if (itemExe && itemExe === executableOfWindow(window)) return true;

  return intersects(itemKeys(item, startMenu), windowKeys(window));
}

/** Same application for two dock items (used when merging a new entry into the dock). */
export function isSameAppItem(
  a: AppOrFileWegItem,
  b: AppOrFileWegItem,
  startMenu: StartMenuSource = emptyMenu,
): boolean {
  if (a.umid && b.umid) return a.umid.toLowerCase() === b.umid.toLowerCase();
  const aExe = executableOfItem(a);
  const bExe = executableOfItem(b);
  if (aExe && bExe && aExe === bExe) return true;
  return intersects(itemKeys(a, startMenu), itemKeys(b, startMenu));
}

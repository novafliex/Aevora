import type { UserAppWindow, WegItem } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

interface ReconcileOptions {
  /** Bulk lookup for the current snapshot, equivalent to filtering with matches. */
  windowsForItem?: (item: AppOrFileWegItem) => UserAppWindow[];
  matches: (item: AppOrFileWegItem, window: UserAppWindow) => boolean;
  sameApplication: (a: AppOrFileWegItem, b: AppOrFileWegItem) => boolean;
  isInTray: (item: AppOrFileWegItem) => boolean;
  createItem: (window: UserAppWindow) => AppOrFileWegItem | undefined;
  insertionBoundary: string;
}

/** Preserve the stored ordering and pinned entries. The first matching pinned entry
 * claims its windows before any temporary entry is considered. */
export function reconcileDockItems(
  items: WegItem[], windows: UserAppWindow[], options: ReconcileOptions,
): WegItem[] {
  const applications = items.filter((item): item is AppOrFileWegItem => item.type === "AppOrFile");
  const pinned = applications.filter(item => item.pinned);
  const covered = new Set<string>();
  const removed = new Set<string>();
  const survivingApps: AppOrFileWegItem[] = [];
  const matching = new Map(applications.map(item => [
    item.id,
    options.windowsForItem?.(item) ?? windows.filter(window => options.matches(item, window)),
  ]));
  const record = (item: AppOrFileWegItem, owned: UserAppWindow[]) => {
    survivingApps.push(item);
    for (const window of owned) covered.add(window.id);
  };

  for (const item of pinned) record(item, matching.get(item.id) ?? []);
  for (const item of applications) {
    if (item.pinned) continue;
    const owned = matching.get(item.id) ?? [];
    const uncovered = owned.some(window => !covered.has(window.id));
    const trayOnly = !owned.length && !survivingApps.some(existing => options.sameApplication(existing, item)) &&
      options.isInTray(item);
    if (uncovered || trayOnly) {
      record(item, owned);
    } else {
      removed.add(item.id);
    }
  }

  const additions: AppOrFileWegItem[] = [];
  const ids = new Set(items.filter(item=>!removed.has(item.id)).map(item=>item.id));
  for (const window of windows) {
    if (covered.has(window.id)) continue;
    // A new group may already represent this window.
    if (additions.some(item => options.matches(item, window))) continue;
    const item = options.createItem(window);
    if (!item || ids.has(item.id)) continue;
    const existing = survivingApps.find(candidate=>options.sameApplication(candidate,item));
    if (existing && options.matches(existing,window)) continue;
    additions.push(item);
    ids.add(item.id);
  }

  if (!removed.size && !additions.length) return items;
  const kept = items.filter(item => !removed.has(item.id));
  const index = kept.findIndex(item => item.id === options.insertionBoundary);
  kept.splice(index < 0 ? kept.length : index, 0, ...additions);
  return kept;
}

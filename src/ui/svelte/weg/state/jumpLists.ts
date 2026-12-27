import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import type { AppJumpList, Relaunch } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

interface JumpListApp {
  path: string | null;
  umid: string | null;
  relaunch: Relaunch | null;
}

interface TrackedApp {
  app: JumpListApp;
  users: number;
  list?: AppJumpList;
  pending?: Promise<void>;
  queued?: Promise<void>;
}

const apps = new Map<string, TrackedApp>();

function appOf(item: AppOrFileWegItem): JumpListApp {
  return { path: item.path || null, umid: item.umid ?? null, relaunch: item.relaunch ?? null };
}

function refresh(entry: TrackedApp): Promise<void> {
  if (entry.pending) {
    // A disk change during a read needs one more read, even if many events arrive.
    entry.queued ??= entry.pending.then(() => {
      delete entry.queued;
      return entry.users ? refresh(entry) : undefined;
    });
    return entry.queued;
  }

  entry.pending = invoke(SeelenCommand.GetAppJumpList, entry.app)
    .then((list) => {
      entry.list = list;
    })
    .catch(console.error)
    .finally(() => {
      delete entry.pending;
    });
  return entry.pending;
}

subscribe(SeelenEvent.JumpListsChanged, () => {
  for (const entry of apps.values()) {
    if (entry.users) void refresh(entry);
  }
});

export const jumpListsState = {
  /** Split windows and drag overlays share one list. Svelte releases each user on effect cleanup. */
  load(item: AppOrFileWegItem) {
    const app = appOf(item);
    const key = JSON.stringify(app);
    const entry: TrackedApp = apps.get(key) ?? { app, users: 0 };
    if (!apps.has(key)) {
      apps.set(key, entry);
      void refresh(entry);
    }
    entry.users++;
    return () => {
      if (--entry.users) return;
      // Let a same-flush remount reuse the list without retaining closed apps.
      queueMicrotask(() => {
        if (!entry.users && apps.get(key) === entry) apps.delete(key);
      });
    };
  },
  /** A removed app must not reopen its menu or overwrite a later mount's list. */
  async reload(item: AppOrFileWegItem) {
    const key = JSON.stringify(appOf(item));
    const entry = apps.get(key);
    if (!entry?.users) return false;
    await refresh(entry);
    return entry.users > 0 && apps.get(key) === entry;
  },
  get(item: AppOrFileWegItem): AppJumpList | undefined {
    return apps.get(JSON.stringify(appOf(item)))?.list;
  },
};

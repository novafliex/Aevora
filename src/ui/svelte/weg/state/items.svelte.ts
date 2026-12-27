import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { placeInHost } from "libs/ui/pluginPlacement.ts";
import type { PluginId, WegItem, WegItems, StartMenuItem } from "@seelen-ui/lib/types";
import { debounce } from "lodash";
import { emit, listen } from "@tauri-apps/api/event";
import type { AppOrFileWegItem, SeparatorWegItem } from "../types.ts";
import { getStartMenuItems } from "../appManagement/startMenu.ts";
import { isSameAppItem, isWindowOfItem } from "../appManagement/appIdentity.ts";
import { reconcileDockItems } from "../appManagement/lifecycle.ts";
import { isRunningInTray } from "./tray.svelte.ts";
import { interactables } from "./windows.svelte.ts";
import { plugins, wegItems } from "./getters.svelte.ts";
import { isHorizontalDock } from "./settings.svelte.ts";
import { stableUUID } from "libs/ui/utils.ts";

interface OptimisticDockState {
  isReorderDisabled: boolean;
  items: WegItem[];
}

interface SyncPayload {
  source: string;
  state: OptimisticDockState;
}

const CLIENT_ID = crypto.randomUUID();

export const HARDCODED_SEPARATOR_LEFT: SeparatorWegItem = {
  id: "hardcoded-separator-1",
  type: "Separator",
};

export const HARDCODED_SEPARATOR_RIGHT: SeparatorWegItem = {
  id: "hardcoded-separator-2",
  type: "Separator",
};

function getStateFromStored(state: WegItems): OptimisticDockState {
  // check used for duplicate ids
  const seen = new Set<string>([HARDCODED_SEPARATOR_LEFT.id, HARDCODED_SEPARATOR_RIGHT.id]);
  const sanitize = (items: WegItem[]) =>
    items.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });

  return {
    isReorderDisabled: state.isReorderDisabled,
    items: [
      ...sanitize(state.left),
      HARDCODED_SEPARATOR_LEFT,
      ...sanitize(state.center),
      HARDCODED_SEPARATOR_RIGHT,
      ...sanitize(state.right),
    ],
  };
}

let _dockState = $state(getStateFromStored(wegItems.value));

export const dockState = {
  get isReorderDisabled() {
    return _dockState.isReorderDisabled;
  },
  get items() {
    return _dockState.items;
  },
  get state() {
    return _dockState;
  },
  set state(value: OptimisticDockState) {
    _dockState = value;
  },
  set items(value: WegItem[]) {
    _dockState = { ..._dockState, items: value };
  },
};

subscribe(SeelenEvent.WegAddItem, (e) => {
  const item: AppOrFileWegItem = {
    ...e.payload,
    id: crypto.randomUUID(),
    type: "AppOrFile",
  };

  // the app could already be on the dock, pinned or only open, so it is pinned instead of
  // being added again.
  const existing = _dockState.items.find(
    (i): i is AppOrFileWegItem => i.type === "AppOrFile" && isSameAppOrFile(i, item, startMenuItems),
  );
  if (existing) {
    if (!existing.pinned) {
      dockStateActions.pinApp(existing.id);
    }
    return;
  }

  const items = [..._dockState.items];
  const separatorIdx = items.findIndex((i) => i.id === HARDCODED_SEPARATOR_RIGHT.id);
  items.splice(separatorIdx, 0, item);
  _dockState = { ..._dockState, items };
});

subscribe(SeelenEvent.PluginEnabled, (e) => {
  dockStateActions.addPlugin(e.payload);
});

subscribe(SeelenEvent.WegItemsChanged, (e) => {
  // Reload the entire dock state from the backend
  _dockState = getStateFromStored(e.payload);
});

let isRemoteUpdate = false;
listen<SyncPayload>("hidden::sync-dock-items", ({ payload }) => {
  if (payload.source === CLIENT_ID) return;
  if (JSON.stringify(payload.state) !== JSON.stringify(_dockState)) {
    isRemoteUpdate = true;
    _dockState = payload.state;
  }
});

const emitSyncEvent = debounce((state: OptimisticDockState) => {
  emit<SyncPayload>("hidden::sync-dock-items", { source: CLIENT_ID, state });
}, 300);

/** Same application (AppIdentity): same app id, or the same executable when an id is missing. */
function isSameAppOrFile(
  a: AppOrFileWegItem,
  b: AppOrFileWegItem,
  startMenu: readonly StartMenuItem[] = [],
): boolean {
  return isSameAppItem(a, b, startMenu);
}

/** Start Menu entries, resolved once (shared with the window matching). */
let startMenuItems: StartMenuItem[] = $state([]);
getStartMenuItems().then((items) => {
  startMenuItems = items;
});

export function listToGroups(items: WegItem[], includeSeparator = false) {
  let idx1 = items.findIndex((i) => typeof i !== "string" && i.id === HARDCODED_SEPARATOR_LEFT.id);
  let idx2 = items.findIndex((i) => typeof i !== "string" && i.id === HARDCODED_SEPARATOR_RIGHT.id);
  if (idx1 > idx2) {
    [idx1, idx2] = [idx2, idx1];
  }
  return {
    left: items.slice(0, idx1),
    center: includeSeparator ? items.slice(idx1, idx2 + 1) : items.slice(idx1 + 1, idx2),
    right: items.slice(idx2 + 1),
  };
}

let pendingSave = false;
const saveDockState = debounce(async (state: OptimisticDockState) => {
  pendingSave = false;
  console.trace("Saving dock state");
  await invoke(SeelenCommand.StateWriteWegItems, {
    items: {
      isReorderDisabled: state.isReorderDisabled,
      ...listToGroups(state.items),
    },
  });
}, 1000);

let mounted = false;
$effect.root(() => {
  $effect(() => {
    const state = _dockState;

    if (!mounted) {
      mounted = true;
      return;
    }

    if (isRemoteUpdate) {
      isRemoteUpdate = false;
      return;
    }

    emitSyncEvent(state);
    pendingSave = true;
    saveDockState(state);
  });
});

subscribe(SeelenEvent.PluginPlacementChanged, ({ payload }) => {
  const [target, plugin, side, key] = payload;
  if (target !== "@seelen/weg" || (side && !key)) return;
  const items = placeInHost<WegItem>(
    _dockState.items,
    (item) => item.type === "Plugin" && item.plugin === plugin,
    side,
    { type: "Plugin", plugin, id: key ?? "" },
  );
  if (items === _dockState.items) return;
  emitSyncEvent.cancel();
  // Each monitor receives the edit. Only reschedule a write for unsaved local changes.
  isRemoteUpdate = !pendingSave;
  _dockState = { ..._dockState, items };
});

export const dockStateActions = {
  remove(idToRemove: string) {
    _dockState = {
      ..._dockState,
      items: _dockState.items.filter((item) => item.id !== idToRemove),
    };
  },
  pinApp(id: string) {
    _dockState = {
      ..._dockState,
      items: _dockState.items.map((item) => (item.id === id ? { ...item, pinned: true } : item)),
    };
  },
  unpinApp(id: string) {
    _dockState = {
      ..._dockState,
      items: _dockState.items.map((item) => (item.id === id ? { ...item, pinned: false } : item)),
    };
  },
  addMediaModule() {
    if (!_dockState.items.some((i) => i.type === "Media")) {
      _dockState = {
        ..._dockState,
        items: [..._dockState.items, { id: crypto.randomUUID(), type: "Media" }],
      };
    }
  },
  removeMediaModule() {
    _dockState = {
      ..._dockState,
      items: _dockState.items.filter((i) => i.type !== "Media"),
    };
  },
  addPlugin(plugin: PluginId) {
    if (!plugins.value.some((p) => p.id === plugin)) return;
    if (_dockState.items.some((i) => i.type === "Plugin" && i.plugin === plugin)) return;
    _dockState = {
      ..._dockState,
      items: [..._dockState.items, { id: crypto.randomUUID(), type: "Plugin", plugin }],
    };
  },
  removePlugin(plugin: PluginId) {
    _dockState = {
      ..._dockState,
      items: _dockState.items.filter((i) => !(i.type === "Plugin" && i.plugin === plugin)),
    };
  },
  /** Inserts a new separator next to whichever rendered item is closest to the given cursor position. */
  addSeparatorNear(cursor: { x: number; y: number }) {
    const newSeparator: SeparatorWegItem = { id: crypto.randomUUID(), type: "Separator" };
    const items = [..._dockState.items];

    const containers = Array.from(
      document.querySelectorAll<HTMLElement>(".weg-item-drag-container"),
    );

    let insertIdx = items.findIndex((i) => i.id === HARDCODED_SEPARATOR_RIGHT.id);

    if (containers.length > 0) {
      const horizontal = isHorizontalDock();
      let nearestId: string | undefined;
      let nearestDist = Infinity;
      let insertAfter = false;

      for (const el of containers) {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(cursor.x - cx, cursor.y - cy);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestId = el.dataset.itemId;
          insertAfter = horizontal ? cursor.x > cx : cursor.y > cy;
        }
      }

      const nearestIdx = items.findIndex((i) => i.id === nearestId);
      if (nearestIdx !== -1) {
        insertIdx = insertAfter ? nearestIdx + 1 : nearestIdx;
      }
    }

    items.splice(insertIdx, 0, newSeparator);
    _dockState = { ..._dockState, items };
  },
};

$effect.root(() => {
  $effect(() => {
    const pluginIds = new Set(plugins.value.map((p) => p.id));
    const hasStalePlugin = _dockState.items.some(
      (item) => item.type === "Plugin" && !pluginIds.has(item.plugin),
    );
    if (!hasStalePlugin) return;

    _dockState = {
      ..._dockState,
      items: _dockState.items.filter(
        (item) => !(item.type === "Plugin" && !pluginIds.has(item.plugin)),
      ),
    };
  });
});

// Native window/tray events are already reactive. Reconcile one snapshot per event,
// retaining object identity when no app was added, removed, or regrouped.
$effect.root(() => {
  $effect(() => {
    const windows = interactables.value;
    const state = _dockState;
    const next = reconcileDockItems(state.items, windows, {
      matches: (item, window) => isWindowOfItem(item, window, startMenuItems),
      sameApplication: (a,b) => isSameAppOrFile(a,b,startMenuItems),
      isInTray: item => isRunningInTray(item,startMenuItems),
      insertionBoundary: HARDCODED_SEPARATOR_RIGHT.id,
      createItem: window => {
        const key = window.umid ?? window.process.path?.toString();
        if (!key) return undefined;
        return {
          id: stableUUID(key.toLowerCase().replaceAll("\\", "/")),
          type: "AppOrFile",
          displayName: window.appName,
          umid: window.umid ?? null,
          path: window.process.path?.toString() ?? "",
          pinned: false,
          preventPinning: window.preventPinning,
          relaunch: window.relaunch ?? null,
        };
      },
    });
    if (next !== state.items) _dockState = { ...state, items: next };
  });
});

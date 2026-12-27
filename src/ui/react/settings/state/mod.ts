import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { batch, computed, effect, signal } from "@preact/signals";
import { flushGlass } from "./glass.ts";
import { SerialWorkQueue } from "libs/ui/svelte/utils/serialWorkQueue.ts";
import { Modal } from "antd";
import { monitors } from "./system";
import { cloneDeep } from "lodash";
import i18n from "../i18n";
import { hasPermissionsChanges, restorePermissionsToLastSaved, savePermissions, permissionEditRevision } from "./permissions";

export const DEFAULT_SETTINGS = await invoke(SeelenCommand.StateGetDefaultSettings);

export const settings = signal(await invoke(SeelenCommand.StateGetSettings, { path: null }));
const initialSettings = signal(JSON.stringify(settings.value));
subscribe(SeelenEvent.StateSettingsChanged, ({ payload }) => {
  const dirty = JSON.stringify(settings.peek()) !== initialSettings.peek();
  if (!dirty) {
    batch(() => {
      settings.value = payload;
      initialSettings.value = JSON.stringify(payload);
    });
  }
});

export const language = computed(() => settings.value.language);

const hasSettingsChanges = computed(() => initialSettings.value !== JSON.stringify(settings.value));
export const hasChanges = computed(() => hasSettingsChanges.value || hasPermissionsChanges.value);
export const needRestart = signal(false);

const bundledAppConfigs = await invoke(SeelenCommand.StateGetSettingsByApp);
export const appsConfig = computed(() => [...bundledAppConfigs, ...settings.value.byApp]);

async function persist() {
  try {
    if (hasPermissionsChanges.value) {
      await savePermissions();
    }
  } catch (error) {
    Modal.error({
      title: "Error on Save",
      content: String(error),
      centered: true,
    });
    return false;
  }

  if (!hasSettingsChanges.value) {
    return true;
  }

  const s = settings.value;

  const referenced = new Set<string>();
  const wallConfig = s.byWidget["@seelen/wallpaper-manager"];
  if (wallConfig?.defaultCollection) referenced.add(wallConfig.defaultCollection);
  Object.values(s.monitorsV3).forEach((m) => {
    if (m.wallpaperCollection) referenced.add(m.wallpaperCollection);
    Object.values(m.byWorkspace ?? {}).forEach((ws) => {
      if (ws.wallpaperCollection) referenced.add(ws.wallpaperCollection);
    });
  });

  const cleaned = {
    ...s,
    wallpaperCollections: s.wallpaperCollections.filter((c) => !c.hidden || referenced.has(c.id)),
  };

  try {
    await invoke(SeelenCommand.StateWriteSettings, {
      settings: cleaned,
    });
    batch(() => {
      initialSettings.value = JSON.stringify(cleaned);
      if (settings.peek() === s) settings.value = cleaned;
    });
    return true;
  } catch (error) {
    Modal.error({
      title: "Error on Save",
      content: String(error),
      centered: true,
    });
    return false;
  }
}

const writes = new SerialWorkQueue();
export function saveSettings() {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = undefined;
  return writes.enqueue(async () => {
    await flushGlass();
    return persist();
  }).catch((error) => {
    Modal.error({ title: "Error on Save", content: String(error), centered: true });
    return false;
  });
}

/** Explicit close/restart must not discard edits made during an older save. */
export async function saveSettingsUntilClean(): Promise<boolean> {
  do {
    if (!(await saveSettings())) return false;
    await flushGlass();
  } while (hasChanges.value);
  return true;
}

let autoSaveTimer: ReturnType<typeof setTimeout> | undefined;

// Aevora: settings auto-save shortly after any change; the header no longer needs explicit save.
effect(() => {
  void settings.value;
  void permissionEditRevision.value;
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  if (!hasChanges.value) return;
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = undefined;
    void saveSettings();
  }, 450);
});

const defaultMonitorConfig = await invoke(SeelenCommand.StateGetDefaultMonitorSettings);
effect(() => {
  const current = settings.peek();
  const baseline = JSON.parse(initialSettings.peek()) as typeof current;
  const updated = { ...current.monitorsV3 };
  let changed = false;
  for (const monitor of monitors.value) {
    if (!updated[monitor.id]) {
      updated[monitor.id] = cloneDeep(defaultMonitorConfig);
      baseline.monitorsV3[monitor.id] ??= cloneDeep(defaultMonitorConfig);
      changed = true;
    }
  }
  if (changed) batch(() => {
    settings.value = { ...current, monitorsV3: updated };
    initialSettings.value = JSON.stringify(baseline);
  });
});

effect(() => {
  i18n.changeLanguage(language.value);
});

export function restoreToLastSaved() {
  settings.value = JSON.parse(initialSettings.value);
  restorePermissionsToLastSaved();
}

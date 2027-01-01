import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { batch, computed, effect, signal } from "@preact/signals";
import { flushGlass } from "./glass.ts";
import { SerialWorkQueue } from "libs/ui/svelte/utils/serialWorkQueue.ts";
import { Modal } from "antd";
import { monitors } from "./system";
import { cloneDeep } from "lodash";
import { applyLocalEdits } from "./settingsEdit.ts";
import i18n from "../i18n";
import { hasPermissionsChanges, restorePermissionsToLastSaved, savePermissions, permissionEditRevision } from "./permissions";

export const DEFAULT_SETTINGS = await invoke(SeelenCommand.StateGetDefaultSettings);

const defaultMonitorConfig = await invoke(SeelenCommand.StateGetDefaultMonitorSettings);
const initialRaw = await invoke(SeelenCommand.StateGetSettings, { path: null });
type SettingsSnapshot = typeof initialRaw;

// Monitor defaults are useful in the editor, but they are not user edits
// unless a setting inside that synthetic monitor was actually changed.
function displaySnapshot(snapshot: SettingsSnapshot): SettingsSnapshot {
  const updated = { ...snapshot.monitorsV3 };
  let changed = false;
  for (const monitor of monitors.value) {
    if (!updated[monitor.id]) {
      updated[monitor.id] = cloneDeep(defaultMonitorConfig);
      changed = true;
    }
  }
  return changed ? { ...snapshot, monitorsV3: updated } : snapshot;
}

let serverBaseline = JSON.stringify(initialRaw);
let settingsWriteActive = false;
let resolvingConflict = false;
export const settings = signal(displaySnapshot(initialRaw));
export const writingSettings = signal(false);
export const saveFailed = signal(false);
const initialSettings = signal(JSON.stringify(settings.value));

function acceptSnapshot(raw: SettingsSnapshot) {
  const displayed = displaySnapshot(raw);
  serverBaseline = JSON.stringify(raw);
  batch(() => {
    settings.value = displayed;
    initialSettings.value = JSON.stringify(displayed);
  });
}

subscribe(SeelenEvent.StateSettingsChanged, ({ payload }) => {
  const dirty = JSON.stringify(settings.peek()) !== initialSettings.peek();
  if (!dirty && !settingsWriteActive && !writingSettings.peek() && !resolvingConflict) acceptSnapshot(payload);
});

// Widgets can write first-run defaults (for example workspace instances) right
// after the settings window loads. Re-read the server snapshot while the draft
// is still pristine so a later toggle never saves a stale baseline over them.
let pristineRefreshInFlight = false;
async function refreshIfPristine() {
  if (
    typeof window === "undefined" ||
    pristineRefreshInFlight ||
    settingsWriteActive ||
    writingSettings.peek() ||
    resolvingConflict
  ) return;
  if (JSON.stringify(settings.peek()) !== initialSettings.peek()) return;
  pristineRefreshInFlight = true;
  try {
    const raw = await invoke(SeelenCommand.StateGetSettings, { path: null });
    if (JSON.stringify(raw) === serverBaseline) return;
    if (settingsWriteActive || writingSettings.peek() || resolvingConflict) return;
    if (JSON.stringify(settings.peek()) !== initialSettings.peek()) return;
    acceptSnapshot(raw);
  } catch {
    // Keep the current snapshot; the next focus or save reconciles again.
  } finally {
    pristineRefreshInFlight = false;
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("focus", () => void refreshIfPristine());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshIfPristine();
  });
  for (const delay of [700, 2200, 5000]) {
    setTimeout(() => void refreshIfPristine(), delay);
  }
}

export const language = computed(() => settings.value.language);

const hasSettingsChanges = computed(() => initialSettings.value !== JSON.stringify(settings.value));
export const hasChanges = computed(() => hasSettingsChanges.value || hasPermissionsChanges.value);
// Keep the session baseline fixed across autosaves. Reverting or rolling back
// either setting must remove its restart request.
export const needRestart = computed(() =>
  settings.value.hardwareAcceleration !== initialRaw.hardwareAcceleration ||
  settings.value.sharedWidgetRenderer !== initialRaw.sharedWidgetRenderer ||
  settings.value.unstableOptimizations !== initialRaw.unstableOptimizations
);

const bundledAppConfigs = await invoke(SeelenCommand.StateGetSettingsByApp);
export const appsConfig = computed(() => [...bundledAppConfigs, ...settings.value.byApp]);

function requestConflictResolution(error: unknown) {
  if (resolvingConflict) return;
  resolvingConflict = true;
  async function resolve(keepEdits: boolean) {
    try {
      const raw = await invoke(SeelenCommand.StateGetSettings, { path: null });
      const displayed = displaySnapshot(raw);
      const base = JSON.parse(initialSettings.peek()) as SettingsSnapshot;
      const draft = keepEdits ? applyLocalEdits(base, settings.peek(), displayed) : displayed;
      serverBaseline = JSON.stringify(raw);
      resolvingConflict = false;
      batch(() => {
        initialSettings.value = JSON.stringify(displayed);
        settings.value = draft;
      });
    } catch (refreshError) {
      resolvingConflict = false;
      Modal.error({ title: "Error reloading settings", content: String(refreshError), centered: true });
    }
  }
  const zh = i18n.language.startsWith("zh");
  Modal.confirm({
    title: zh ? "设置已在其他窗口修改" : "Settings changed in another window",
    content: zh
      ? `${String(error)}。可以保留本次编辑并重新保存，或重新加载已保存的设置（放弃未保存的设置编辑）。`
      : `${String(error)}. Keep your edits and retry against current settings, or reload and discard unsaved settings edits.`,
    okText: zh ? "保留我的修改" : "Keep my edits",
    cancelText: zh ? "重新加载设置" : "Reload saved settings",
    closable: false,
    maskClosable: false,
    keyboard: false,
    centered: true,
    onOk: () => resolve(true),
    onCancel: () => resolve(false),
  });
}

async function persist() {
  if (resolvingConflict) return false;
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

  const s = cloneDeep(settings.peek());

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

  const expected = JSON.parse(serverBaseline) as SettingsSnapshot;
  const displayBaseline = JSON.parse(initialSettings.peek()) as SettingsSnapshot;
  const desired = applyLocalEdits(displayBaseline, cleaned, expected);
  settingsWriteActive = true;
  try {
    let actual = await invoke(SeelenCommand.StateMergeSettings, { expected, settings: desired });
    // The native writer can publish another change while this response is
    // travelling. Prefer an authoritative refresh, keeping the merge result
    // as a valid fallback if the refresh fails.
    try {
      actual = await invoke(SeelenCommand.StateGetSettings, { path: null });
    } catch (error) {
      console.error("Unable to refresh merged settings", error);
    }
    const displayed = displaySnapshot(actual);
    const rebased = applyLocalEdits(s, settings.peek(), displayed);
    serverBaseline = JSON.stringify(actual);
    batch(() => {
      initialSettings.value = JSON.stringify(displayed);
      settings.value = rebased;
    });
    return true;
  } catch (error) {
    if (String(error).includes("Settings changed concurrently")) {
      requestConflictResolution(error);
    } else {
      // A rejected response may follow a successful disk write. Prefer readback,
      // retaining edits made after this particular request was dispatched.
      let confirmed = expected;
      let refreshed = false;
      try {
        confirmed = await invoke(SeelenCommand.StateGetSettings, { path: null });
        refreshed = true;
      } catch (refreshError) {
        console.error("Settings readback failed", refreshError);
      }
      const displayed = displaySnapshot(confirmed);
      const newer = { ...applyLocalEdits(s, settings.peek(), displayed) };
      // Keep failed workspace edits available for explicit retry. Never replay
      // an entry list over an independently changed server version.
      const workspace = "@local/aevora-workspace" as keyof SettingsSnapshot["byWidget"];
      const prior = displayBaseline.byWidget[workspace];
      const edited = settings.peek().byWidget[workspace];
      const retryWorkspace = edited && JSON.stringify(edited) !== JSON.stringify(prior)
        && JSON.stringify(displayed.byWidget[workspace]) === JSON.stringify(prior);
      if (retryWorkspace) {
        newer.byWidget = { ...newer.byWidget, [workspace]: edited };
      }
      serverBaseline = JSON.stringify(confirmed);
      batch(() => {
        initialSettings.value = JSON.stringify(displayed);
        settings.value = newer;
      });
      if (retryWorkspace) clearTimeout(autoSaveTimer);
      const zh = language.peek()?.startsWith("zh");
      Modal.error({
        title: zh ? "未能确认设置已保存" : "Could not confirm settings were saved",
        content: retryWorkspace ? String(error) + (zh
          ? "。工作区修改已保留，可从导航栏重试。"
          : ". Workspace edits retained. Retry from navigation.") : refreshed ? String(error) : String(error) + (zh
          ? "。读取失败，已使用上次确认的配置。"
          : ". Readback failed. Using the last confirmed settings."),
        centered: true,
      });
    }
    return false;
  } finally {
    settingsWriteActive = false;
  }
}

const writes = new SerialWorkQueue();
export function saveSettings() {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = undefined;
  return writes.enqueue(async () => {
    writingSettings.value = true;
    try {
      await flushGlass();
      const saved = await persist();
      saveFailed.value = !saved;
      return saved;
    } catch (error) {
      saveFailed.value = true;
      throw error;
    } finally {
      writingSettings.value = false;
    }
  }).catch((error) => {
    Modal.error({ title: "Error on Save", content: String(error), centered: true });
    return false;
  });
}

/** Explicit close/restart must not discard edits made during an older save. */
export async function saveSettingsUntilClean(): Promise<boolean> {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("aevora:flush-settings"));
  // Bounded: a persistent server conflict or editor that keeps re-dirtying
  // the state must fail visibly instead of holding the button/close forever.
  for (let round = 0; round < 8; round++) {
    if (!(await saveSettings())) return false;
    await flushGlass();
    if (!hasChanges.value) return true;
  }
  return false;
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

effect(() => {
  const current = settings.peek();
  const baseline = JSON.parse(initialSettings.peek()) as SettingsSnapshot;
  const updated = displaySnapshot(current);
  const updatedBaseline = displaySnapshot(baseline);
  if (updated !== current || updatedBaseline !== baseline) batch(() => {
    settings.value = updated;
    initialSettings.value = JSON.stringify(updatedBaseline);
  });
});

effect(() => {
  i18n.changeLanguage(language.value);
});

export function restoreToLastSaved() {
  settings.value = JSON.parse(initialSettings.value);
  restorePermissionsToLastSaved();
}

export type ArchiveAction = "backup" | "import" | "restore" | "reset" | "folder";

export async function manageSettings(action: ArchiveAction, file: string | null = null): Promise<string> {
  if (action !== "folder" && !(await saveSettingsUntilClean())) {
    throw new Error(i18n.language.startsWith("zh") ? "请先处理未保存的改动" : "Resolve unsaved edits first.");
  }
  return writes.enqueue(async () => {
    if (action !== "folder" && hasChanges.peek()) throw new Error("Pending edits. Try again.");
    const replacing = action === "import" || action === "restore" || action === "reset";
    if (replacing) writingSettings.value = true;
    const before = settings.peek();
    let result: string;
    let failure: unknown;
    try {
      // The native transaction compares the exact server snapshot, not synthesized monitor defaults.
      result = await (invoke as (command: string, args: Record<string, unknown>) => Promise<string>)(
        "aevora_settings_archive", { action, file, expected: serverBaseline },
      );
    } catch (error) {
      failure = error;
      result = "";
    }
    if (replacing) {
      try {
          const raw = await invoke(SeelenCommand.StateGetSettings, { path: null });
          const display = displaySnapshot(raw);
          const rebased = applyLocalEdits(before, settings.peek(), display);
          batch(() => {
            acceptSnapshot(raw);
            settings.value = rebased;
            saveFailed.value = false;
          });
        } catch (error) {
          saveFailed.value = true;
          throw error;
        } finally {
          writingSettings.value = false;
        }
    }
    if (failure !== undefined) throw failure;
    return result;
  });
}

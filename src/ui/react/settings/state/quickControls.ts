import { emit } from "@tauri-apps/api/event";
import { invoke } from "@seelen-ui/lib";
import { message } from "antd";
import { signal } from "@preact/signals";
import {
  defaultQuickSettingsConfig,
  moveQuickItem,
  normalizeQuickSettingsConfig,
  resetQuickSettingsConfig,
  setQuickItemEnabled,
  type QuickItemId,
  type QuickSettingsConfig,
} from "libs/ui/popover/quickConfig.ts";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

export const quickControls = signal<QuickSettingsConfig>(defaultQuickSettingsConfig());
export const quickControlsLoaded = signal(false);
export const quickControlsError = signal<string | null>(null);

let writeTail: Promise<void> = Promise.resolve();

export async function loadQuickControls(): Promise<void> {
  try {
    const raw = await call("aevora_quick_settings_get");
    quickControls.value = raw && String(raw).trim()
      ? normalizeQuickSettingsConfig(JSON.parse(String(raw)))
      : defaultQuickSettingsConfig();
    quickControlsError.value = null;
  } catch (error) {
    console.error("Failed to load quick controls", error);
    quickControlsError.value = String(error);
  } finally {
    quickControlsLoaded.value = true;
  }
}

async function persist(next: QuickSettingsConfig): Promise<boolean> {
  try {
    await call("aevora_quick_settings_set", { content: JSON.stringify(next, null, 2) + "\n" });
    void emit("aevora://quick-controls-changed").catch(console.error);
    quickControlsError.value = null;
    return true;
  } catch (error) {
    message.error(String(error));
    quickControlsError.value = String(error);
    return false;
  }
}

export function patchQuickControls(
  updater: (current: QuickSettingsConfig) => QuickSettingsConfig,
): Promise<boolean> {
  const previous = quickControls.value;
  const next = updater(previous);
  quickControls.value = next;
  const write = writeTail.then(async () => {
    const ok = await persist(next);
    if (!ok && quickControls.value === next) quickControls.value = previous;
    return ok;
  });
  writeTail = write.then(() => undefined, () => undefined);
  return write;
}

export function toggleQuickItem(id: QuickItemId, enabled: boolean) {
  return patchQuickControls((current) => setQuickItemEnabled(current, id, enabled));
}

export function moveQuickItemInSettings(id: QuickItemId, delta: number) {
  return patchQuickControls((current) => moveQuickItem(current, id, delta));
}

export function resetQuickControls() {
  return patchQuickControls((current) => resetQuickSettingsConfig(current));
}

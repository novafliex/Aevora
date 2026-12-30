import { listen } from "@tauri-apps/api/event";
import { invoke } from "@seelen-ui/lib";

import { LatestSaveQueue } from "libs/ui/svelte/utils/latestSaveQueue.ts";
import {
  defaultQuickSettingsConfig,
  moveQuickItem,
  normalizeQuickSettingsConfig,
  resetQuickSettingsConfig,
  setQuickItemEnabled,
  type QuickItemConfig,
  type QuickItemId,
  type QuickSettingsConfig,
} from "./configModel.ts";
export {
  QUICK_ITEM_DEFINITIONS,
  QUICK_ITEM_IDS,
  QUICK_ITEM_ORDER,
  defaultQuickSettingsConfig,
  normalizeQuickSettingsConfig,
  type QuickItemConfig,
  type QuickItemId,
  type QuickSettingsConfig,
} from "./configModel.ts";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

let config = $state<QuickSettingsConfig>(defaultQuickSettingsConfig());
let loaded = false;
let loading = $state(false);
let readError = $state<string | null>(null);
let saveError = $state<string | null>(null);
let saving = $state(false);

const writer = new LatestSaveQueue<string>(
  (content) => call("aevora_quick_settings_set", { content }),
  (status, error) => {
    saving = status === "saving";
    saveError = status === "error" ? String(error) : null;
  },
);

function save() {
  writer.submit(JSON.stringify(config, null, 2) + "\n");
}

export async function loadQuickSettingsConfig(): Promise<void> {
  if (loaded || loading) return;
  loading = true;
  try {
    const text = await call("aevora_quick_settings_get");
    config = !text || !String(text).trim()
      ? defaultQuickSettingsConfig()
      : normalizeQuickSettingsConfig(JSON.parse(String(text)));
    readError = null;
    loaded = true;
  } catch (error) {
    // Keep the file untouched. Defaults remain usable for temporary system
    // controls, but layout edits cannot replace unreadable/future data.
    readError = String(error);
  } finally {
    loading = false;
  }
}

// The toolbar can keep this window warm across edits in Settings.
void listen("aevora://quick-controls-changed", () => {
  if (saving || saveError) return;
  loaded = false;
  void loadQuickSettingsConfig();
}).catch(console.error);

class QuickSettingsConfigState {
  get items(): QuickItemConfig[] {
    return config.items;
  }

  get visibleItems(): QuickItemId[] {
    return config.items.filter((item) => item.enabled).map((item) => item.id);
  }

  isEnabled(id: QuickItemId): boolean {
    return config.items.find((item) => item.id === id)?.enabled ?? false;
  }

  get editable(): boolean { return !loading && !readError && loaded; }
  get readError(): string | null { return readError; }
  get saveError(): string | null { return saveError; }
  get saving(): boolean { return saving; }
  retryRead(): void { void loadQuickSettingsConfig(); }
  retrySave(): void { writer.retry(); }

  toggle(id: QuickItemId): void {
    if (!this.editable) return;
    config = setQuickItemEnabled(config, id, !this.isEnabled(id));
    save();
  }

  setEnabled(id: QuickItemId, enabled: boolean): void {
    if (!this.editable) return;
    config = setQuickItemEnabled(config, id, enabled);
    save();
  }

  move(id: QuickItemId, delta: number): void {
    if (!this.editable || !Number.isInteger(delta)) return;
    const next = moveQuickItem(config, id, delta);
    if (next === config) return;
    config = next;
    save();
  }

  reset(): void {
    if (!this.editable) return;
    config = resetQuickSettingsConfig(config);
    save();
  }
}

export const quickSettingsConfig = new QuickSettingsConfigState();

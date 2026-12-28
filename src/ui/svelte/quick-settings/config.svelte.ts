import { invoke, SeelenCommand } from "@seelen-ui/lib";

import { LatestSaveQueue } from "libs/ui/svelte/utils/latestSaveQueue.ts";
import {
  defaultQuickSettingsConfig,
  normalizeQuickSettingsConfig,
  resetQuickSettingsConfig,
  type QuickSection,
  type QuickSettingsConfig,
} from "./configModel.ts";
export { QUICK_SECTIONS, defaultQuickSettingsConfig, normalizeQuickSettingsConfig, type QuickSection } from "./configModel.ts";

const STORAGE_FILE = "quick-settings.json";
let config = $state<QuickSettingsConfig>(defaultQuickSettingsConfig());
let loaded = false;
let loading = $state(false);
let readError = $state<string | null>(null);
let saveError = $state<string | null>(null);
let saving = $state(false);

const writer = new LatestSaveQueue<string>(
  (content) => invoke(SeelenCommand.WriteFile, { filename: STORAGE_FILE, content }),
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
    const text = await invoke(SeelenCommand.ReadFileIfExists, { filename: STORAGE_FILE });
    config = text === null ? defaultQuickSettingsConfig() : normalizeQuickSettingsConfig(JSON.parse(text));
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

class QuickSettingsConfigState {
  get order(): QuickSection[] {
    return config.order;
  }

  get enabled(): Record<QuickSection, boolean> {
    return config.enabled;
  }

  get visibleSections(): QuickSection[] {
    return config.order.filter((section) => config.enabled[section]);
  }

  isEnabled(section: QuickSection): boolean {
    return config.enabled[section];
  }

  get editable(): boolean { return !loading && !readError && loaded; }
  get readError(): string | null { return readError; }
  get saveError(): string | null { return saveError; }
  get saving(): boolean { return saving; }
  retryRead(): void { void loadQuickSettingsConfig(); }
  retrySave(): void { writer.retry(); }

  toggle(section: QuickSection): void {
    if (!this.editable) return;
    config = {
      ...config,
      enabled: { ...config.enabled, [section]: !config.enabled[section] },
    };
    save();
  }

  move(section: QuickSection, delta: number): void {
    if (!this.editable || !Number.isInteger(delta)) return;
    const order = [...config.order];
    const from = order.indexOf(section);
    if (from < 0) return;
    const to = Math.max(0, Math.min(order.length - 1, from + delta));
    if (to === from) return;
    order.splice(from, 1);
    order.splice(to, 0, section);
    config = { ...config, order };
    save();
  }

  reset(): void {
    if (!this.editable) return;
    config = resetQuickSettingsConfig(config);
    save();
  }
}

export const quickSettingsConfig = new QuickSettingsConfigState();

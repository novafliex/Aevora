import { invoke, SeelenCommand } from "@seelen-ui/lib";

export const QUICK_SECTIONS = ["toggles", "brightness", "audio", "battery", "links"] as const;
export type QuickSection = (typeof QUICK_SECTIONS)[number];

export interface QuickSettingsConfig {
  version: 1;
  order: QuickSection[];
  enabled: Record<QuickSection, boolean>;
}

const STORAGE_FILE = "quick-settings.json";

export function defaultQuickSettingsConfig(): QuickSettingsConfig {
  return {
    version: 1,
    order: [...QUICK_SECTIONS],
    enabled: { toggles: true, brightness: true, audio: true, battery: true, links: true },
  };
}

export function normalizeQuickSettingsConfig(raw: unknown): QuickSettingsConfig {
  const base = defaultQuickSettingsConfig();
  if (!raw || typeof raw !== "object") return base;
  const entry = raw as Record<string, any>;
  const valid = new Set<string>(QUICK_SECTIONS);
  const order: QuickSection[] = [];
  if (Array.isArray(entry.order)) {
    for (const item of entry.order) {
      if (typeof item === "string" && valid.has(item) && !order.includes(item as QuickSection)) {
        order.push(item as QuickSection);
      }
    }
  }
  for (const section of QUICK_SECTIONS) {
    if (!order.includes(section)) order.push(section);
  }
  const enabled = { ...base.enabled };
  for (const section of QUICK_SECTIONS) {
    if (typeof entry.enabled?.[section] === "boolean") {
      enabled[section] = entry.enabled[section];
    }
  }
  return { version: 1, order, enabled };
}

let config = $state<QuickSettingsConfig>(defaultQuickSettingsConfig());
let loaded = false;

async function save() {
  try {
    await invoke(SeelenCommand.WriteFile, {
      filename: STORAGE_FILE,
      content: JSON.stringify(config, null, 2) + "\n",
    });
  } catch (error) {
    console.error("Failed to save quick settings config", error);
  }
}

export async function loadQuickSettingsConfig(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const text = await invoke(SeelenCommand.ReadFile, { filename: STORAGE_FILE });
    config = normalizeQuickSettingsConfig(JSON.parse(text));
  } catch {
    config = defaultQuickSettingsConfig();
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

  toggle(section: QuickSection): void {
    config = {
      ...config,
      enabled: { ...config.enabled, [section]: !config.enabled[section] },
    };
    void save();
  }

  move(section: QuickSection, delta: number): void {
    const order = [...config.order];
    const from = order.indexOf(section);
    if (from < 0) return;
    const to = Math.max(0, Math.min(order.length - 1, from + delta));
    if (to === from) return;
    order.splice(from, 1);
    order.splice(to, 0, section);
    config = { ...config, order };
    void save();
  }

  reset(): void {
    config = defaultQuickSettingsConfig();
    void save();
  }
}

export const quickSettingsConfig = new QuickSettingsConfigState();

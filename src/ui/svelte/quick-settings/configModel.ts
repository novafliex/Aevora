export const QUICK_SECTIONS = ["toggles", "brightness", "audio", "battery", "links"] as const;
export type QuickSection = (typeof QUICK_SECTIONS)[number];

export interface QuickSettingsConfig {
  version: 1;
  order: QuickSection[];
  enabled: Record<QuickSection, boolean>;
  [extension: string]: unknown;
}

export function defaultQuickSettingsConfig(): QuickSettingsConfig {
  return {
    version: 1,
    order: [...QUICK_SECTIONS],
    enabled: { toggles: true, brightness: true, audio: true, battery: true, links: true },
  };
}

function objectValue(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Legacy unversioned objects are accepted. An unsupported version or malformed
 * top-level value is never converted into a writable default replacement. */
export function normalizeQuickSettingsConfig(raw: unknown): QuickSettingsConfig {
  if (!objectValue(raw)) throw new Error("Invalid control center configuration");
  if (raw.version !== undefined && raw.version !== 1) throw new Error("Unsupported control center configuration version");
  const base = defaultQuickSettingsConfig();
  const valid = new Set<string>(QUICK_SECTIONS);
  const order: QuickSection[] = [];
  if (Array.isArray(raw.order)) {
    for (const item of raw.order) {
      if (typeof item === "string" && valid.has(item) && !order.includes(item as QuickSection)) order.push(item as QuickSection);
    }
  }
  for (const section of QUICK_SECTIONS) {
    if (!order.includes(section)) order.push(section);
  }
  const rawEnabled = objectValue(raw.enabled) ? raw.enabled : {};
  const enabled = { ...rawEnabled, ...base.enabled };
  for (const section of QUICK_SECTIONS) {
    if (typeof rawEnabled[section] === "boolean") enabled[section] = rawEnabled[section];
  }
  return { ...raw, version: 1, order, enabled };
}

export function resetQuickSettingsConfig(config: QuickSettingsConfig): QuickSettingsConfig {
  const defaults = defaultQuickSettingsConfig();
  return { ...config, order: defaults.order, enabled: { ...config.enabled, ...defaults.enabled } };
}

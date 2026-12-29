export const QUICK_ITEM_IDS = [
  "wifi",
  "bluetooth",
  "darkMode",
  "dnd",
  "brightness",
  "volume",
  "battery",
  "airplane",
  "hotspot",
  "hdr",
] as const;

export type QuickItemId = (typeof QUICK_ITEM_IDS)[number];
export type QuickItemKind = "primary" | "toggle" | "slider" | "battery" | "link";

export interface QuickItemDefinition {
  id: QuickItemId;
  kind: QuickItemKind;
  optional: boolean;
  defaultEnabled: boolean;
  zh: string;
  en: string;
}

export const QUICK_ITEM_DEFINITIONS: Record<QuickItemId, QuickItemDefinition> = {
  wifi: { id: "wifi", kind: "primary", optional: false, defaultEnabled: true, zh: "Wi-Fi", en: "Wi-Fi" },
  bluetooth: { id: "bluetooth", kind: "primary", optional: false, defaultEnabled: true, zh: "蓝牙", en: "Bluetooth" },
  darkMode: { id: "darkMode", kind: "toggle", optional: false, defaultEnabled: true, zh: "深色模式", en: "Dark mode" },
  dnd: { id: "dnd", kind: "toggle", optional: false, defaultEnabled: true, zh: "勿扰模式", en: "Do not disturb" },
  brightness: { id: "brightness", kind: "slider", optional: false, defaultEnabled: true, zh: "显示亮度", en: "Brightness" },
  volume: { id: "volume", kind: "slider", optional: false, defaultEnabled: true, zh: "系统音量", en: "Volume" },
  battery: { id: "battery", kind: "battery", optional: false, defaultEnabled: true, zh: "电池与电源", en: "Battery & power" },
  airplane: { id: "airplane", kind: "link", optional: true, defaultEnabled: false, zh: "飞行模式", en: "Airplane mode" },
  hotspot: { id: "hotspot", kind: "toggle", optional: true, defaultEnabled: false, zh: "移动热点", en: "Mobile hotspot" },
  hdr: { id: "hdr", kind: "toggle", optional: true, defaultEnabled: false, zh: "HDR", en: "HDR" },
};

export const QUICK_ITEM_ORDER: QuickItemId[] = [...QUICK_ITEM_IDS];

export interface QuickItemConfig {
  id: QuickItemId;
  enabled: boolean;
}

export interface QuickSettingsConfig {
  version: 2;
  items: QuickItemConfig[];
  [extension: string]: unknown;
}

const LEGACY_SECTIONS = ["toggles", "brightness", "audio", "battery", "links"] as const;
const LEGACY_SECTION_ITEMS: Record<(typeof LEGACY_SECTIONS)[number], QuickItemId[]> = {
  toggles: ["wifi", "bluetooth", "darkMode"],
  brightness: ["brightness"],
  audio: ["volume"],
  battery: ["battery"],
  links: ["dnd"],
};

function objectValue(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isQuickItemId(value: unknown): value is QuickItemId {
  return typeof value === "string" && (QUICK_ITEM_IDS as readonly string[]).includes(value);
}

export function defaultQuickItemEnabled(id: QuickItemId): boolean {
  return QUICK_ITEM_DEFINITIONS[id].defaultEnabled;
}

export function defaultQuickSettingsConfig(): QuickSettingsConfig {
  return {
    version: 2,
    items: QUICK_ITEM_IDS.map((id) => ({ id, enabled: defaultQuickItemEnabled(id) })),
  };
}

function normalizeV2(raw: Record<string, unknown>): QuickSettingsConfig {
  if (!Array.isArray(raw.items)) {
    throw new Error("Invalid control center configuration");
  }
  const seen = new Set<QuickItemId>();
  const items: QuickItemConfig[] = [];
  for (const entry of raw.items) {
    if (!objectValue(entry) || !isQuickItemId(entry.id) || seen.has(entry.id)) continue;
    seen.add(entry.id);
    items.push({
      id: entry.id,
      enabled: typeof entry.enabled === "boolean" ? entry.enabled : defaultQuickItemEnabled(entry.id),
    });
  }
  for (const id of QUICK_ITEM_IDS) {
    if (!seen.has(id)) items.push({ id, enabled: defaultQuickItemEnabled(id) });
  }
  return { ...raw, version: 2, items };
}

/** v1 stored section order + enabled flags; v2 stores per-item order + visibility. */
function migrateLegacy(raw: Record<string, unknown>): QuickSettingsConfig {
  const rawOrder = Array.isArray(raw.order) ? raw.order : [];
  const order: (typeof LEGACY_SECTIONS)[number][] = [];
  for (const value of rawOrder) {
    if (typeof value === "string" && (LEGACY_SECTIONS as readonly string[]).includes(value) && !order.includes(value as any)) {
      order.push(value as any);
    }
  }
  for (const section of LEGACY_SECTIONS) {
    if (!order.includes(section)) order.push(section);
  }
  const rawEnabled = objectValue(raw.enabled) ? raw.enabled : {};
  const items: QuickItemConfig[] = [];
  for (const section of order) {
    for (const id of LEGACY_SECTION_ITEMS[section]) {
      const enabled = typeof rawEnabled[section] === "boolean"
        ? rawEnabled[section] as boolean
        : defaultQuickItemEnabled(id);
      items.push({ id, enabled });
    }
  }
  for (const id of QUICK_ITEM_IDS) {
    if (!items.some((item) => item.id === id)) {
      items.push({ id, enabled: defaultQuickItemEnabled(id) });
    }
  }
  const migrated: Record<string, unknown> = { ...raw };
  delete migrated.order;
  delete migrated.enabled;
  return { ...migrated, version: 2, items };
}

/** Legacy unversioned/v1 objects migrate to v2. Unsupported versions and malformed
 * top-level values are rejected rather than silently replaced. */
export function normalizeQuickSettingsConfig(raw: unknown): QuickSettingsConfig {
  if (!objectValue(raw)) throw new Error("Invalid control center configuration");
  if (raw.version === 2) return normalizeV2(raw);
  if (raw.version === undefined || raw.version === 1) return migrateLegacy(raw);
  throw new Error("Unsupported control center configuration version");
}

export function resetQuickSettingsConfig(config: QuickSettingsConfig): QuickSettingsConfig {
  return { ...config, version: 2, items: defaultQuickSettingsConfig().items };
}

export function moveQuickItem(
  config: QuickSettingsConfig,
  id: QuickItemId,
  delta: number,
): QuickSettingsConfig {
  if (!Number.isInteger(delta) || delta === 0) return config;
  const index = config.items.findIndex((item) => item.id === id);
  if (index < 0) return config;
  const target = Math.max(0, Math.min(config.items.length - 1, index + delta));
  if (target === index) return config;
  const items = [...config.items];
  const [entry] = items.splice(index, 1);
  items.splice(target, 0, entry!);
  return { ...config, items };
}

export function setQuickItemEnabled(
  config: QuickSettingsConfig,
  id: QuickItemId,
  enabled: boolean,
): QuickSettingsConfig {
  return {
    ...config,
    items: config.items.map((item) => (item.id === id ? { ...item, enabled } : item)),
  };
}

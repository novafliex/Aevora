/**
 * Aevora Workspaces — pure data model.
 *
 * The whole workspace widget is driven by one JSON document. UI code only renders this
 * model and calls the operations below; nothing here touches files, processes or the DOM.
 */

export const WORKSPACE_CONFIG_VERSION = 1;

export const ITEM_TYPES = ["application", "folder", "file", "url", "command"] as const;
export type WorkspaceItemType = (typeof ITEM_TYPES)[number];

export interface WorkspaceItem {
  id: string;
  name: string;
  type: WorkspaceItemType;
  /** Executable / .lnk / shell:AppsFolder / folder / file / http(s) URL / command line. */
  target: string;
  /** data: URL, "builtin:<glyph>" or a short emoji/text glyph. Empty means default by type. */
  icon: string;
  /** Optional launch arguments. */
  args: string;
  /** Optional launch working directory. */
  workingDir: string;
}

export interface WorkspaceGroup {
  id: string;
  name: string;
  icon: string;
  visible: boolean;
  /** Optional per-group column count override. */
  columns?: number;
  /** Optional per-group item gap override (px at 1x). */
  gap?: number;
  /** Optional per-group tile width ratio (tileWidth = iconSize * widthRatio). */
  widthRatio?: number;
  items: WorkspaceItem[];
}

export interface WorkspaceSettings {
  /** Default columns per row for groups without an override. */
  columns: number;
  /** Icon size in px at 1x. */
  iconSize: number;
  /** Default item gap in px at 1x. */
  iconGap: number;
  /** Spacing between groups in px at 1x. */
  groupGap: number;
  /** Card alpha multiplier, 0.2..1. */
  cardOpacity: number;
  anchor: "left" | "right";
  offsetX: number;
  offsetY: number;
  showTitles: boolean;
  showDividers: boolean;
}

export interface WorkspaceConfig {
  version: number;
  settings: WorkspaceSettings;
  groups: WorkspaceGroup[];
}

export interface WorkspaceItemDraft {
  name?: string;
  type?: WorkspaceItemType;
  target?: string;
  icon?: string;
  args?: string;
  workingDir?: string;
}

export interface LegacyApp {
  group?: string;
  path?: string;
  name?: string;
  icon?: string;
}

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  columns: 4,
  iconSize: 34,
  iconGap: 14,
  groupGap: 33,
  cardOpacity: 1,
  anchor: "left",
  offsetX: 0,
  offsetY: 0,
  showTitles: true,
  showDividers: true,
};

export const DEFAULT_GROUP_ICON = "✦";
export const DEFAULT_WIDTH_RATIO = 80 / 34;

export const BUILTIN_ICONS = {
  grad: "builtin:grad",
  folder: "builtin:folder",
  terminal: "builtin:terminal",
  file: "builtin:file",
  url: "builtin:url",
  app: "builtin:app",
  command: "builtin:command",
} as const;

export function cloneConfig<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createId(prefix = "id"): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj?.randomUUID) {
    return `${prefix}-${cryptoObj.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isWorkspaceItemType(value: unknown): value is WorkspaceItemType {
  return typeof value === "string" && (ITEM_TYPES as readonly string[]).includes(value);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeIcon(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  // Never persist giant inline payloads by accident; data URLs are capped at 256 KiB.
  if (trimmed.startsWith("data:") && trimmed.length > 256 * 1024) return fallback;
  return trimmed.slice(0, 32_000);
}

export function inferItemType(
  target: string,
  hint?: { isDirectory?: boolean },
): WorkspaceItemType {
  const value = (target || "").trim();
  if (/^https?:\/\//i.test(value)) return "url";
  if (/^shell:appsFolder\\/i.test(value)) return "application";
  if (/^(cmd|command|shell):/i.test(value) && !/^shell:appsFolder\\/i.test(value)) {
    // `shell:` paths other than AppsFolder are filesystem/shell targets rather than command lines.
    if (!/^cmd:/i.test(value)) return "file";
  }
  if (/^cmd:/i.test(value)) return "command";
  if (hint?.isDirectory) return "folder";
  const withoutTrailing = value.replace(/[\\/]+$/, "");
  const base = withoutTrailing.split(/[\\/]/).pop() || "";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  if (["exe", "lnk", "msc", "bat", "cmd", "com", "ps1"].includes(ext)) return "application";
  if (!ext) return "folder";
  if (["url", "webloc"].includes(ext)) return "url";
  return "file";
}

export function nameFromTarget(target: string, type?: WorkspaceItemType): string {
  const value = (target || "").trim();
  if (!value) return "未命名";
  if (type === "url" || /^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const path = url.pathname.replace(/\/+$/, "");
      const last = path.split("/").pop();
      return last || url.hostname;
    } catch {
      return value;
    }
  }
  const cleaned = value.replace(/[\\/]+$/, "");
  const base = cleaned.split(/[\\/]/).pop() || cleaned;
  if (/\.(exe|lnk|bat|cmd|com)$/i.test(base)) return base.replace(/\.[^.]+$/, "");
  return base;
}

export function defaultIconFor(
  item: Pick<WorkspaceItem, "type" | "name" | "target">,
): string {
  if (item.type === "folder") {
    return /(^|[\\/])course(work)?$/i.test(item.target.replace(/[\\/]+$/, "")) ||
      /^course$/i.test(item.name)
      ? BUILTIN_ICONS.grad
      : BUILTIN_ICONS.folder;
  }
  if (item.type === "file") return BUILTIN_ICONS.file;
  if (item.type === "url") return BUILTIN_ICONS.url;
  if (item.type === "command") return BUILTIN_ICONS.command;
  if (/terminal/i.test(item.name)) return BUILTIN_ICONS.terminal;
  return BUILTIN_ICONS.app;
}

export function createDefaultSettings(): WorkspaceSettings {
  return { ...DEFAULT_SETTINGS };
}

export function createEmptyConfig(): WorkspaceConfig {
  return {
    version: WORKSPACE_CONFIG_VERSION,
    settings: createDefaultSettings(),
    groups: [],
  };
}

/** A legacy Seelen/Seelen-FLIEX widget item (e.g. `apps.json`). */
export function createItemFromTarget(
  target: string,
  options: {
    name?: string;
    type?: WorkspaceItemType;
    icon?: string;
    args?: string;
    workingDir?: string;
    isDirectory?: boolean;
  } = {},
): WorkspaceItem {
  const trimmed = target.trim();
  const type = options.type ?? inferItemType(trimmed, { isDirectory: options.isDirectory });
  const name = (options.name || nameFromTarget(trimmed, type) || "未命名").trim();
  const item: WorkspaceItem = {
    id: createId("item"),
    name,
    type,
    target: trimmed,
    icon: options.icon ?? "",
    args: options.args ?? "",
    workingDir: options.workingDir ?? "",
  };
  if (!item.icon) item.icon = defaultIconFor(item);
  return item;
}

export function normalizeItem(raw: unknown): WorkspaceItem | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  const target = asString(entry.target ?? entry.path).trim();
  if (!target) return null;
  const type = isWorkspaceItemType(entry.type) ? entry.type : inferItemType(target);
  const name = asString(entry.name ?? entry.displayName, "").trim() || nameFromTarget(target, type);
  const item: WorkspaceItem = {
    id: asString(entry.id, "").trim() || createId("item"),
    name,
    type,
    target,
    icon: normalizeIcon(entry.icon, ""),
    args: asString(entry.args, ""),
    workingDir: asString(entry.workingDir ?? entry.working_dir ?? entry.cwd, ""),
  };
  if (!item.icon) item.icon = defaultIconFor(item);
  return item;
}

export function normalizeGroup(raw: unknown): WorkspaceGroup | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  const name = asString(entry.name, "").trim();
  if (!name) return null;
  const rawItems = Array.isArray(entry.items) ? entry.items : [];
  const items = rawItems
    .map((item) => normalizeItem(item))
    .filter((item): item is WorkspaceItem => item !== null);
  const group: WorkspaceGroup = {
    id: asString(entry.id, "").trim() || createId("group"),
    name: name.slice(0, 80),
    icon: normalizeIcon(entry.icon, DEFAULT_GROUP_ICON),
    visible: asBoolean(entry.visible, true),
    items,
  };
  if (entry.columns !== undefined && entry.columns !== null) {
    group.columns = Math.round(clampNumber(entry.columns, 1, 12, DEFAULT_SETTINGS.columns));
  }
  if (entry.gap !== undefined && entry.gap !== null) {
    group.gap = Math.round(clampNumber(entry.gap, 4, 48, DEFAULT_SETTINGS.iconGap));
  }
  if (entry.widthRatio !== undefined && entry.widthRatio !== null) {
    group.widthRatio = clampNumber(entry.widthRatio, 1.8, 3.4, DEFAULT_WIDTH_RATIO);
  }
  return group;
}

export function normalizeSettings(raw: unknown): WorkspaceSettings {
  const entry = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    columns: Math.round(clampNumber(entry.columns, 1, 12, DEFAULT_SETTINGS.columns)),
    iconSize: Math.round(clampNumber(entry.iconSize, 24, 96, DEFAULT_SETTINGS.iconSize)),
    iconGap: Math.round(clampNumber(entry.iconGap, 4, 48, DEFAULT_SETTINGS.iconGap)),
    groupGap: Math.round(clampNumber(entry.groupGap, 8, 96, DEFAULT_SETTINGS.groupGap)),
    cardOpacity: clampNumber(entry.cardOpacity, 0.2, 1, DEFAULT_SETTINGS.cardOpacity),
    anchor: entry.anchor === "right" ? "right" : "left",
    offsetX: Math.round(clampNumber(entry.offsetX, -2400, 2400, DEFAULT_SETTINGS.offsetX)),
    offsetY: Math.round(clampNumber(entry.offsetY, -2400, 2400, DEFAULT_SETTINGS.offsetY)),
    showTitles: asBoolean(entry.showTitles, DEFAULT_SETTINGS.showTitles),
    showDividers: asBoolean(entry.showDividers, DEFAULT_SETTINGS.showDividers),
  };
}

/** Normalize arbitrary JSON into a safe config. Missing/invalid data falls back to defaults. */
export function normalizeConfig(raw: unknown, fallback?: WorkspaceConfig): WorkspaceConfig {
  if (!raw || typeof raw !== "object") {
    return fallback ? cloneConfig(fallback) : createEmptyConfig();
  }
  const entry = raw as Record<string, unknown>;
  const settings = normalizeSettings(entry.settings);
  const rawGroups = Array.isArray(entry.groups) ? entry.groups : [];
  const groups = rawGroups
    .map((group) => normalizeGroup(group))
    .filter((group): group is WorkspaceGroup => group !== null);
  // Ensure group ids are unique; otherwise drag/drop and edits would target the wrong group.
  const seen = new Set<string>();
  for (const group of groups) {
    if (seen.has(group.id)) group.id = createId("group");
    seen.add(group.id);
    const seenItems = new Set<string>();
    for (const item of group.items) {
      if (seenItems.has(item.id)) item.id = createId("item");
      seenItems.add(item.id);
    }
  }
  return { version: WORKSPACE_CONFIG_VERSION, settings, groups };
}

export function parseConfigJson(
  text: string,
  fallback?: WorkspaceConfig,
): { config: WorkspaceConfig; ok: boolean; error?: string } {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("配置根节点不是对象");
    }
    const formatted = raw as Record<string, unknown>;
    if (formatted.version !== undefined && formatted.version !== WORKSPACE_CONFIG_VERSION) {
      throw new Error(`不支持的配置版本: ${String(formatted.version)}`);
    }
    if (!Array.isArray(formatted.groups)) {
      throw new Error("配置缺少 groups 数组");
    }
    return { config: normalizeConfig(raw, fallback), ok: true };
  } catch (error) {
    return {
      config: fallback ? cloneConfig(fallback) : createEmptyConfig(),
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Migrate the old FLIEX widget `apps.json` (array of `{group, path, name, icon}`). */
export function migrateLegacyApps(
  legacy: readonly LegacyApp[],
  baseSettings: WorkspaceSettings = DEFAULT_SETTINGS,
): WorkspaceConfig {
  const groups: WorkspaceGroup[] = [];
  const byLegacyGroup = new Map<string, WorkspaceGroup>();
  for (const app of legacy) {
    const target = (app.path || "").trim();
    if (!target) continue;
    const legacyGroup = (app.group || "general").trim().toLowerCase() || "general";
    let group = byLegacyGroup.get(legacyGroup);
    if (!group) {
      const isAi = legacyGroup === "ai";
      const isDev = legacyGroup === "dev" || legacyGroup === "development";
      group = {
        id: isAi ? "ai-workspace" : isDev ? "development" : `workspace-${legacyGroup}`,
        name: isAi ? "AI Workspace" : isDev ? "Development" : legacyGroup.toUpperCase(),
        icon: isAi ? "✦" : isDev ? "{ }" : DEFAULT_GROUP_ICON,
        visible: true,
        columns: isAi ? 3 : isDev ? 4 : Math.min(4, Math.max(2, legacy.length)),
        gap: isAi ? 15 : 11,
        widthRatio: isAi ? 87 / 34 : 80 / 34,
        items: [],
      };
      byLegacyGroup.set(legacyGroup, group);
      groups.push(group);
    }
    const isFolder = /^[a-z]:\\.*\\$/i.test(target) || (app.group === "dev" && /^[a-z]:\\[^.]*$/i.test(target));
    const oldName = (app.name || "").trim();
    // The old widget displayed "Coursework" as "Course" and used a folder/terminal glyph.
    const legacyCourse = legacyGroup === "dev" && /^course(work)?$/i.test(oldName) &&
      (isFolder || /coursework$/i.test(target));
    const legacyTerminal = legacyGroup === "dev" && /^terminal$/i.test(oldName) &&
      target.toLowerCase().startsWith("shell:appsfolder\\");
    let type: WorkspaceItemType = legacyCourse
      ? "folder"
      : legacyTerminal
        ? "application"
        : inferItemType(target, { isDirectory: isFolder });
    let icon = app.icon || "";
    let name = oldName || nameFromTarget(target, type);
    if (legacyCourse) {
      name = "Course";
      icon = BUILTIN_ICONS.grad;
    } else if (legacyTerminal) {
      icon = BUILTIN_ICONS.terminal;
    } else if (isFolder) {
      icon = BUILTIN_ICONS.folder;
    } else if (!icon) {
      icon = defaultIconFor({ type, name, target });
    }
    group.items.push({
      id: `legacy-${legacyGroup}-${group.items.length + 1}`,
      name,
      type,
      target,
      icon,
      args: asString((app as unknown as Record<string, unknown>).args, ""),
      workingDir: asString((app as unknown as Record<string, unknown>).workingDir, ""),
    });
  }
  return normalizeConfig({
    version: WORKSPACE_CONFIG_VERSION,
    settings: baseSettings,
    groups,
  });
}

function updateGroupIn(
  config: WorkspaceConfig,
  groupId: string,
  updater: (group: WorkspaceGroup) => WorkspaceGroup | null,
): WorkspaceConfig {
  let changed = false;
  const groups: WorkspaceGroup[] = [];
  for (const group of config.groups) {
    if (group.id !== groupId) {
      groups.push(group);
      continue;
    }
    const next = updater(cloneGroup(group));
    if (next) {
      groups.push(next);
      changed = true;
    } else {
      changed = true; // removed
    }
  }
  return changed ? { ...config, groups } : config;
}

function cloneGroup(group: WorkspaceGroup): WorkspaceGroup {
  return { ...group, items: group.items.map((item) => ({ ...item })) };
}

export function updateSettings(
  config: WorkspaceConfig,
  patch: Partial<WorkspaceSettings>,
): WorkspaceConfig {
  return {
    ...config,
    settings: normalizeSettings({ ...config.settings, ...patch }),
  };
}

export function addGroup(
  config: WorkspaceConfig,
  input: { name: string; icon?: string; columns?: number; gap?: number },
): { config: WorkspaceConfig; group: WorkspaceGroup } {
  const name = (input.name || "").trim().slice(0, 80) || "新工作区";
  const group: WorkspaceGroup = {
    id: createId("group"),
    name,
    icon: normalizeIcon(input.icon, DEFAULT_GROUP_ICON),
    visible: true,
    items: [],
  };
  if (input.columns !== undefined) {
    group.columns = Math.round(clampNumber(input.columns, 1, 12, config.settings.columns));
  }
  if (input.gap !== undefined) {
    group.gap = Math.round(clampNumber(input.gap, 4, 48, config.settings.iconGap));
  }
  return {
    config: { ...config, groups: [...config.groups, group] },
    group,
  };
}

export function updateGroup(
  config: WorkspaceConfig,
  groupId: string,
  patch: Partial<Pick<WorkspaceGroup, "name" | "icon" | "visible" | "widthRatio">> & {
    columns?: number | null;
    gap?: number | null;
    widthRatio?: number | null;
  },
): WorkspaceConfig {
  return updateGroupIn(config, groupId, (group) => {
    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, 80);
      if (!name) throw new Error("工作区名称不能为空");
      group.name = name;
    }
    if (patch.icon !== undefined) group.icon = normalizeIcon(patch.icon, group.icon);
    if (patch.visible !== undefined) group.visible = patch.visible;
    if (patch.columns !== undefined) {
      if (patch.columns === null) delete group.columns;
      else group.columns = Math.round(clampNumber(patch.columns, 1, 12, config.settings.columns));
    }
    if (patch.gap !== undefined) {
      if (patch.gap === null) delete group.gap;
      else group.gap = Math.round(clampNumber(patch.gap, 4, 48, config.settings.iconGap));
    }
    if (patch.widthRatio !== undefined) {
      if (patch.widthRatio === null) delete group.widthRatio;
      else group.widthRatio = clampNumber(patch.widthRatio, 1.8, 3.4, DEFAULT_WIDTH_RATIO);
    }
    return group;
  });
}

/** Removes a group from config only. No file or desktop item is ever deleted. */
export function removeGroup(config: WorkspaceConfig, groupId: string): WorkspaceConfig {
  return { ...config, groups: config.groups.filter((group) => group.id !== groupId) };
}

/** Move a group so it ends up at `targetIndex` (post-removal index). */
export function reorderGroups(
  config: WorkspaceConfig,
  groupId: string,
  targetIndex: number,
): WorkspaceConfig {
  const from = config.groups.findIndex((group) => group.id === groupId);
  if (from < 0) return config;
  const groups = [...config.groups];
  const [group] = groups.splice(from, 1);
  if (!group) return config;
  const index = Math.max(0, Math.min(groups.length, Math.trunc(targetIndex)));
  groups.splice(index, 0, group);
  return { ...config, groups };
}

export function moveGroup(
  config: WorkspaceConfig,
  groupId: string,
  delta: number,
): WorkspaceConfig {
  const from = config.groups.findIndex((group) => group.id === groupId);
  if (from < 0) return config;
  const to = Math.max(0, Math.min(config.groups.length - 1, from + delta));
  if (to === from) return config;
  const groups = [...config.groups];
  const [group] = groups.splice(from, 1);
  if (!group) return config;
  groups.splice(to, 0, group);
  return { ...config, groups };
}

function buildItem(
  existing: WorkspaceItemDraft & { id?: string },
  fallbackId?: string,
): WorkspaceItem {
  const target = asString(existing.target, "").trim();
  if (!target) throw new Error("目标路径或地址不能为空");
  const type = isWorkspaceItemType(existing.type) ? existing.type : inferItemType(target);
  const name = asString(existing.name, "").trim() || nameFromTarget(target, type);
  const item: WorkspaceItem = {
    id: fallbackId || asString(existing.id, "").trim() || createId("item"),
    name: name.slice(0, 120),
    type,
    target,
    icon: normalizeIcon(existing.icon, ""),
    args: asString(existing.args, ""),
    workingDir: asString(existing.workingDir, ""),
  };
  if (!item.icon) item.icon = defaultIconFor(item);
  return item;
}

export function addItem(
  config: WorkspaceConfig,
  groupId: string,
  draft: WorkspaceItemDraft,
  index?: number,
): { config: WorkspaceConfig; item: WorkspaceItem } {
  const item = buildItem(draft);
  let inserted = false;
  const next = updateGroupIn(config, groupId, (group) => {
    const at = index === undefined
      ? group.items.length
      : Math.max(0, Math.min(group.items.length, Math.trunc(index)));
    group.items.splice(at, 0, item);
    inserted = true;
    return group;
  });
  if (!inserted) throw new Error("目标工作区不存在");
  return { config: next, item };
}

export function updateItem(
  config: WorkspaceConfig,
  groupId: string,
  itemId: string,
  patch: WorkspaceItemDraft,
): WorkspaceConfig {
  return updateGroupIn(config, groupId, (group) => {
    const index = group.items.findIndex((item) => item.id === itemId);
    const current = group.items[index];
    if (!current) throw new Error("快捷入口不存在");
    group.items[index] = buildItem({ ...current, ...patch }, current.id);
    return group;
  });
}

/** Removes a shortcut from config only; never deletes original files or applications. */
export function removeItem(
  config: WorkspaceConfig,
  groupId: string,
  itemId: string,
): WorkspaceConfig {
  return updateGroupIn(config, groupId, (group) => {
    group.items = group.items.filter((item) => item.id !== itemId);
    return group;
  });
}

/**
 * Move an item between groups or reorder it. `targetIndex` is the index in the destination
 * list after the item has been removed from its source position.
 */
export function moveItem(
  config: WorkspaceConfig,
  fromGroupId: string,
  itemId: string,
  toGroupId: string,
  targetIndex: number,
): WorkspaceConfig {
  const source = config.groups.find((group) => group.id === fromGroupId);
  const target = config.groups.find((group) => group.id === toGroupId);
  if (!source || !target) return config;
  const sourceIndex = source.items.findIndex((item) => item.id === itemId);
  if (sourceIndex < 0) return config;

  if (fromGroupId === toGroupId) {
    const items = source.items.map((item) => ({ ...item }));
    const [item] = items.splice(sourceIndex, 1);
    if (!item) return config;
    const at = Math.max(0, Math.min(items.length, Math.trunc(targetIndex)));
    items.splice(at, 0, item);
    return updateGroupIn(config, fromGroupId, (group) => ({ ...group, items }));
  }

  const item = source.items[sourceIndex];
  if (!item) return config;
  const next = updateGroupIn(config, fromGroupId, (group) => {
    group.items = group.items.filter((entry) => entry.id !== itemId);
    return group;
  });
  return updateGroupIn(next, toGroupId, (group) => {
    const at = Math.max(0, Math.min(group.items.length, Math.trunc(targetIndex)));
    group.items.splice(at, 0, { ...item });
    return group;
  });
}

/** Shift item by one slot inside its group (keyboard/context-menu friendly). */
export function shiftItem(
  config: WorkspaceConfig,
  groupId: string,
  itemId: string,
  delta: number,
): WorkspaceConfig {
  const group = config.groups.find((entry) => entry.id === groupId);
  if (!group) return config;
  const from = group.items.findIndex((item) => item.id === itemId);
  if (from < 0) return config;
  const to = from + delta;
  if (to < 0 || to >= group.items.length) return config;
  // After removing the item, moving right by 1 inserts at the same index; moving left inserts at to.
  const targetIndex = delta > 0 ? to : to;
  return moveItem(config, groupId, itemId, groupId, targetIndex);
}

/** Build shortcut entries for paths dropped from Explorer/Tauri native drag-and-drop. */
export function createItemsFromDroppedPaths(
  paths: readonly string[],
  options?: { isDirectory?: (path: string) => boolean },
): WorkspaceItem[] {
  const items: WorkspaceItem[] = [];
  const seen = new Set<string>();
  for (const raw of paths) {
    const target = raw.trim();
    if (!target) continue;
    const key = target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const isDirectory = options?.isDirectory?.(target) ??
      (!/\.[^\\/.\s]{1,8}$/.test(target.replace(/[\\/]+$/, "")) || /[\\/]$/.test(target));
    const type = inferItemType(target, { isDirectory });
    const item = createItemFromTarget(target, {
      type: /\.lnk$/i.test(target) ? "application" : type,
      isDirectory,
    });
    items.push(item);
  }
  return items;
}

/** Append dropped paths to a target group (creating a group if config has none). */
export function addDroppedPaths(
  config: WorkspaceConfig,
  groupId: string | null,
  paths: readonly string[],
  options?: {
    isDirectory?: (path: string) => boolean;
    names?: Record<string, string>;
  },
): { config: WorkspaceConfig; added: WorkspaceItem[]; groupId: string } {
  let next = config;
  let targetGroupId = groupId;
  if (!targetGroupId || !next.groups.some((group) => group.id === targetGroupId)) {
    targetGroupId = next.groups.find((group) => group.visible)?.id ?? next.groups[0]?.id ?? null;
  }
  if (!targetGroupId) {
    const created = addGroup(next, { name: "我的工作区", icon: "✦" });
    next = created.config;
    targetGroupId = created.group.id;
  }
  const items = createItemsFromDroppedPaths(paths, options);
  for (const item of items) {
    const name = options?.names?.[item.target];
    if (name) item.name = name;
    next = addItem(next, targetGroupId, item).config;
  }
  return { config: next, added: items, groupId: targetGroupId };
}

/** Validate URLs typed by the user so accidental text isn't launched as a malformed URL. */
export function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function visibleGroups(config: WorkspaceConfig): WorkspaceGroup[] {
  return config.groups.filter((group) => group.visible);
}

/** Counts used by the UI header and tests. */
export function configSummary(config: WorkspaceConfig): { groups: number; visibleGroups: number; items: number } {
  return {
    groups: config.groups.length,
    visibleGroups: config.groups.filter((group) => group.visible).length,
    items: config.groups.reduce((total, group) => total + group.items.length, 0),
  };
}

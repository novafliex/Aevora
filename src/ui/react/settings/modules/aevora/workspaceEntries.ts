import type { StartMenuItem } from "@seelen-ui/lib/types";

export const WORKSPACE_ENTRY_LIMIT = 64;

export type WorkspaceEntryType = "app" | "folder" | "file" | "url";

export interface WorkspaceEntry {
  id: string;
  type: WorkspaceEntryType;
  name: string;
  target: string;
  umid?: string;
  iconPath?: string;
}

export interface WorkspaceAppSearchRecord {
  id: number;
  name: string;
  alias: string;
  initials: string;
}

export type WorkspaceAdditionResult =
  | { ok: true; entries: WorkspaceEntry[]; added: WorkspaceEntry[]; skipped: number }
  | { ok: false; code: "empty" | "invalid" | "limit" | "duplicate" };

export type WorkspaceCommitResult =
  | { ok: true; added: number }
  | { ok: false; code: "empty" | "invalid" | "limit" | "duplicate" | "missing" | "save-failed" };

export interface WorkspaceCommitTarget {
  readEntries: () => WorkspaceEntry[] | undefined;
  writeEntries: (entries: WorkspaceEntry[]) => void;
  persist: () => Promise<boolean>;
  hasUnsavedChanges: () => boolean;
  clearSaveFailure: () => void;
}

export function baseName(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  return clean.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || clean;
}

function defaultEntryName(type: WorkspaceEntryType): string {
  return type === "url" ? "新网页" : "新入口";
}

export function workspaceSearchKey(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[\s._-]+/g, "");
}

/** Keep one scan result reusable in the picker; never mutate the source list. */
export function filterAvailableStartMenuApps(items: readonly StartMenuItem[]): StartMenuItem[] {
  return items
    .filter((item) => (item.path || item.umid) && item.display_name && !/uninstall|卸载|remove software/i.test(item.display_name))
    .slice()
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
}

export function buildWorkspaceAppSearch(apps: readonly StartMenuItem[]): WorkspaceAppSearchRecord[] {
  return apps.map((app, id) => {
    const aliasSource = [baseName(app.target || app.path), app.umid || ""].filter(Boolean).join(" ");
    return {
      id,
      name: workspaceSearchKey(app.display_name),
      alias: workspaceSearchKey(aliasSource),
      initials: workspaceSearchKey(
        app.display_name
          .split(/[\s._-]+/)
          .filter(Boolean)
          .map((word) => word[0])
          .join(""),
      ),
    };
  });
}

export function filterWorkspaceApps(index: readonly WorkspaceAppSearchRecord[], query: string): number[] {
  const needle = workspaceSearchKey(query);
  if (!needle) return index.map((item) => item.id);
  return index
    .map(({ id, name, alias, initials }) => ({
      id,
      rank: name === needle
        ? 0
        : name.startsWith(needle)
        ? 1
        : alias === needle
        ? 2
        : name.includes(needle)
        ? 3
        : alias.startsWith(needle) || initials === needle
        ? 4
        : alias.includes(needle)
        ? 5
        : 6,
    }))
    .filter((item) => item.rank < 6)
    .sort((a, b) => a.rank - b.rank || a.id - b.id)
    .map((item) => item.id);
}

/** Canonical form for identity comparison only; raw targets stay untouched. */
export function normalizeWindowsPath(raw: string): string {
  let value = raw.trim().replace(/\//g, "\\");
  if (/^\\\\\?\\UNC\\/i.test(value)) {
    value = "\\\\" + value.slice(8);
  } else if (/^\\\\\?\\/i.test(value)) {
    value = value.slice(4);
  }
  const unc = value.startsWith("\\\\");
  const body = (unc ? value.slice(2) : value).replace(/\\{2,}/g, "\\");
  value = ((unc ? "\\\\" : "") + body).toLowerCase();
  if (/^[a-z]:\\?$/.test(value)) return value.slice(0, 2) + "\\";
  while (value.length > 2 && value.endsWith("\\")) value = value.slice(0, -1);
  return value;
}

interface ParsedWorkspaceUrl {
  identity: string;
  name: string;
}

function parseWorkspaceUrl(target: string): ParsedWorkspaceUrl | null {
  const trimmed = target.trim();
  if (!trimmed) return null;
  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return null;
  }

  let candidate = trimmed;
  const scheme = /^([a-z][a-z0-9+.-]*):(.*)$/is.exec(trimmed);
  if (scheme) {
    const protocol = scheme[1]!.toLowerCase();
    const rest = scheme[2]!;
    if (protocol === "http" || protocol === "https" || protocol === "mailto" || protocol === "tel") {
      candidate = trimmed;
    } else if (/^\d+(?:[/?#][^\\]*)?$/s.test(rest)) {
      // A bare host:port (optionally with a path) such as localhost:3000 is not an unknown URL scheme.
      candidate = "https://" + trimmed;
    } else {
      return null;
    }
  } else if (trimmed.startsWith("//")) {
    candidate = "https:" + trimmed;
  } else {
    candidate = "https://" + trimmed;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  const protocol = url.protocol.toLowerCase();
  if (!["http:", "https:", "mailto:", "tel:"].includes(protocol)) return null;
  if ((protocol === "http:" || protocol === "https:") && !url.hostname) return null;

  let identity: string;
  if (protocol === "mailto:" || protocol === "tel:") {
    identity = `${protocol}${url.pathname}${url.search}${url.hash}`;
  } else {
    const credentials = url.username || url.password
      ? `${url.username}${url.password ? ":" + url.password : ""}@`
      : "";
    const port = url.port ? `:${url.port}` : "";
    // Only scheme and host are case-insensitive; path, query and hash keep their case.
    identity = `${protocol}//${credentials}${url.hostname.toLowerCase()}${port}${url.pathname}${url.search}${url.hash}`;
  }
  const name = protocol === "mailto:" || protocol === "tel:"
    ? url.pathname || trimmed
    : url.hostname.replace(/^www\./i, "") || url.pathname.replace(/^\/+/, "") || trimmed;
  return { identity, name };
}

export function workspaceUrlIdentity(target: string): string | null {
  return parseWorkspaceUrl(target)?.identity ?? null;
}

export function validateWorkspaceUrl(target: string):
  | { ok: true; target: string; identity: string; name: string }
  | { ok: false } {
  const parsed = parseWorkspaceUrl(target);
  if (!parsed) return { ok: false };
  return { ok: true, target: target.trim(), identity: parsed.identity, name: parsed.name };
}

export function workspaceEntryFromUrl(target: string, id: string = crypto.randomUUID()): WorkspaceEntry | null {
  const parsed = validateWorkspaceUrl(target);
  if (!parsed.ok) return null;
  return { id, type: "url", name: parsed.name, target: parsed.target };
}

export function workspaceEntryFromPath(
  type: "app" | "folder" | "file",
  target: string,
  id: string = crypto.randomUUID(),
): WorkspaceEntry {
  return { id, type, name: baseName(target) || defaultEntryName(type), target };
}

export function workspaceEntryFromStartMenu(app: StartMenuItem, id: string = crypto.randomUUID()): WorkspaceEntry {
  const umid = app.umid || undefined;
  const target = app.path || (umid ? "shell:AppsFolder\\" + umid : "");
  return {
    id,
    type: "app",
    target,
    name: app.display_name,
    iconPath: app.target || undefined,
    umid,
  };
}

/**
 * Returns every alias that identifies an entry across old and new configurations.
 * Old shortcut entries store the .lnk target and the resolved .exe as iconPath;
 * legacy presets store the resolved .exe directly as target.
 */
export function workspaceEntryIdentityKeys(entry: WorkspaceEntry): string[] {
  const keys = new Set<string>();
  const target = typeof entry.target === "string" ? entry.target.trim() : "";
  const umid = entry.umid?.trim().toLowerCase();

  if (entry.type === "app") {
    if (!target || /^shell:AppsFolder\\/i.test(target)) {
      const id = umid || target.replace(/^shell:AppsFolder\\/i, "").trim().toLowerCase();
      if (id) keys.add("app-id:" + id);
      return [...keys];
    }
    const targetKey = normalizeWindowsPath(target);
    if (targetKey) keys.add("app-path:" + targetKey);
    const icon = entry.iconPath?.trim();
    if (icon && /\.(exe|lnk|bat|cmd)$/i.test(icon)) {
      const iconKey = normalizeWindowsPath(icon);
      if (iconKey) keys.add("app-path:" + iconKey);
    }
    if (umid) keys.add("app-id:" + umid);
    return [...keys];
  }

  if (entry.type === "url") {
    const parsed = parseWorkspaceUrl(target);
    keys.add("url:" + (parsed ? parsed.identity : target));
    return [...keys];
  }

  if (target) keys.add(`${entry.type}:${normalizeWindowsPath(target)}`);
  return [...keys];
}

export function collectWorkspaceEntryKeys(entries: readonly WorkspaceEntry[]): Set<string> {
  const keys = new Set<string>();
  for (const entry of entries) {
    for (const key of workspaceEntryIdentityKeys(entry)) keys.add(key);
  }
  return keys;
}

export function prepareWorkspaceAdditions(
  existing: readonly WorkspaceEntry[],
  draft: readonly WorkspaceEntry[],
  limit = WORKSPACE_ENTRY_LIMIT,
): WorkspaceAdditionResult {
  if (!draft.length) return { ok: false, code: "empty" };

  for (const item of draft) {
    if (!item || !["app", "folder", "file", "url"].includes(item.type)) {
      return { ok: false, code: "invalid" };
    }
    if (typeof item.target !== "string" || !item.target.trim()) {
      return { ok: false, code: "invalid" };
    }
    if (item.type === "url" && !validateWorkspaceUrl(item.target).ok) {
      return { ok: false, code: "invalid" };
    }
  }

  const seen = collectWorkspaceEntryKeys(existing);
  const added: WorkspaceEntry[] = [];
  let skipped = 0;
  for (const item of draft) {
    const keys = workspaceEntryIdentityKeys(item);
    if (!keys.length || keys.some((key) => seen.has(key))) {
      skipped += 1;
      continue;
    }
    for (const key of keys) seen.add(key);
    added.push(item);
  }

  if (!added.length) return { ok: false, code: "duplicate" };
  if (existing.length + added.length > limit) return { ok: false, code: "limit" };
  return { ok: true, entries: [...existing, ...added], added, skipped };
}

function entryListsEqual(left: readonly WorkspaceEntry[], right: readonly WorkspaceEntry[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((item, index) => {
    const other = right[index];
    return other != null
      && item.id === other.id
      && item.type === other.type
      && item.name === other.name
      && item.target === other.target
      && item.umid === other.umid
      && item.iconPath === other.iconPath;
  });
}

/**
 * Apply a draft atomically through the caller's settings adapter. A failed write
 * restores the previous entry list so cancelling never leaves config dirty.
 */
export async function commitWorkspaceDraft(
  draft: readonly WorkspaceEntry[],
  limit: number,
  target: WorkspaceCommitTarget,
): Promise<WorkspaceCommitResult> {
  const previous = target.readEntries();
  if (!previous) return { ok: false, code: "missing" };
  const prepared = prepareWorkspaceAdditions(previous, draft, limit);
  if (!prepared.ok) return { ok: false, code: prepared.code };

  target.writeEntries(prepared.entries);
  let saved = false;
  try {
    saved = await target.persist();
  } catch {
    saved = false;
  }
  if (!saved) {
    const current = target.readEntries();
    if (current && entryListsEqual(current, prepared.entries)) {
      target.writeEntries(previous);
    }
    if (!target.hasUnsavedChanges()) target.clearSaveFailure();
    return { ok: false, code: "save-failed" };
  }
  return { ok: true, added: prepared.added.length };
}

import { IconPackManager, invoke, SeelenCommand, Settings, Widget } from "@seelen-ui/lib";

type EntryType = "app" | "folder" | "file" | "url";
type Layout = "grid" | "horizontal" | "vertical";
type Material = "glass" | "solid" | "none";

interface WorkspaceEntry {
  id: string;
  type: EntryType;
  name: string;
  target: string;
  umid?: string;
}

interface WorkspaceConfig {
  title: string;
  showTitle: boolean;
  layout: Layout;
  iconSize: number;
  gap: number;
  material: Material;
  opacity: number;
  radius: number;
  entries: WorkspaceEntry[];
}

const WIDGET_ID = "@local/aevora-workspace";
const ENTRY_TYPES: EntryType[] = ["app", "folder", "file", "url"];
const LAYOUTS: Layout[] = ["grid", "horizontal", "vertical"];
const widget = Widget.self;
const root = document.getElementById("workspace-root")!;
const head = document.getElementById("workspace-head")!;
const titleEl = document.getElementById("workspace-title")!;
const entriesEl = document.getElementById("workspace-entries")!;
const emptyEl = document.getElementById("workspace-empty")!;
const statusEl = document.getElementById("workspace-status")!;
let statusTimer: number | undefined;
const requested = new Set<string>();

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function fileName(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  const segment = clean.split(/[\\/]/).pop() || clean;
  return segment.replace(/\.[^.]+$/, "") || segment;
}

function fallbackName(type: EntryType, target: string): string {
  if (!target) return type === "url" ? "网页" : type === "folder" ? "文件夹" : type === "app" ? "应用" : "文件";
  if (type === "url") {
    try {
      return new URL(target).hostname.replace(/^www\./, "") || target;
    } catch {
      return target;
    }
  }
  return fileName(target);
}

function normalizeConfig(value: Record<string, unknown>): WorkspaceConfig {
  const layout = LAYOUTS.includes(value.layout as Layout) ? (value.layout as Layout) : "grid";
  const rawEntries = Array.isArray(value.entries) ? value.entries : [];
  const seen = new Set<string>();
  const entries: WorkspaceEntry[] = [];
  for (const raw of rawEntries.slice(0, 64)) {
    if (!record(raw)) continue;
    const type = ENTRY_TYPES.includes(raw.type as EntryType) ? (raw.type as EntryType) : null;
    const target = cleanText(raw.target, 2048);
    if (!type || !target) continue;
    let id = cleanText(raw.id, 80) || crypto.randomUUID();
    if (seen.has(id)) id = crypto.randomUUID();
    seen.add(id);
    entries.push({
      id,
      type,
      target,
      name: cleanText(raw.name, 120) || fallbackName(type, target),
      umid: cleanText(raw.umid, 512) || undefined,
    });
  }
  const material: Material = value.material === "solid" || value.material === "none"
    ? value.material
    : value.background === false
    ? "none"
    : "glass";
  return {
    title: cleanText(value.title, 60) || "工作区",
    showTitle: value.showTitle !== false,
    layout,
    iconSize: Math.round(clamp(value.iconSize, 28, 96, 48)),
    gap: Math.round(clamp(value.gap, 2, 32, 12)),
    material,
    opacity: Math.round(clamp(value.opacity, 30, 100, 82)),
    radius: Math.round(clamp(value.radius, 0, 32, 18)),
    entries,
  };
}

const instanceId = widget.decoded.instanceId;
function readConfig(settings: Settings): WorkspaceConfig {
  const byWidget = settings.inner.byWidget as unknown as Record<string, unknown>;
  const rootConfig = byWidget[WIDGET_ID];
  const base = record(rootConfig) ? rootConfig : {};
  const instances = record(base.$instances) ? base.$instances : {};
  const instance = instanceId && record(instances[instanceId]) ? instances[instanceId] : {};
  return normalizeConfig({ ...base, ...instance });
}

let icons: IconPackManager | null = null;
let currentConfig: WorkspaceConfig | null = null;
let renderQueued = false;

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    if (currentConfig) render(currentConfig);
  });
}

function showStatus(text: string) {
  statusEl.textContent = text;
  statusEl.dataset.showing = "true";
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    statusEl.dataset.showing = "false";
  }, 3200);
}

function svgIcon(kind: "url" | "folder" | "file" | "app"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  if (kind === "url") {
    path.setAttribute("d", "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18");
  } else if (kind === "folder") {
    path.setAttribute("d", "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z");
  } else if (kind === "app") {
    path.setAttribute("d", "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z");
  } else {
    path.setAttribute("d", "M6 3.5h8l4 4v13H6zM14 3.5v4h4");
  }
  svg.append(path);
  return svg;
}

function iconFor(entry: WorkspaceEntry): HTMLElement {
  const box = document.createElement("span");
  box.className = "workspace-entry-icon";
  if (entry.type === "url") {
    box.append(svgIcon("url"));
    return box;
  }
  const args = { path: entry.target, umid: entry.umid ?? null };
  const icon = icons?.getIcon(args) ?? null;
  if (!icon) {
    const key = `${entry.umid || ""}|${entry.target}`;
    if (!requested.has(key)) {
      requested.add(key);
      IconPackManager.requestIconExtraction({ path: entry.target, umid: entry.umid }).catch(() => undefined);
    }
  }
  const src = icon
    ? (document.documentElement.dataset.aevoraTheme === "light"
      ? icon.light ?? icon.base ?? icon.dark
      : icon.dark ?? icon.base ?? icon.light)
    : null;
  if (src) {
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.src = src;
    img.addEventListener("error", () => {
      box.replaceChildren(svgIcon(entry.type === "folder" ? "folder" : entry.type === "app" ? "app" : "file"));
    }, { once: true });
    box.append(img);
  } else {
    box.append(svgIcon(entry.type === "folder" ? "folder" : entry.type === "app" ? "app" : "file"));
  }
  return box;
}

async function openEntry(entry: WorkspaceEntry) {
  let target = entry.target.trim();
  if (!target) {
    showStatus("此入口尚未设置目标");
    return;
  }
  if (entry.type === "url") {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
      if (!/^(https?|mailto|tel):/i.test(target)) {
        showStatus("仅支持 http、https、mailto 或 tel 链接");
        return;
      }
    } else {
      target = "https://" + target;
    }
  }
  try {
    await invoke(SeelenCommand.OpenFile, { path: target });
    statusEl.dataset.showing = "false";
  } catch {
    showStatus(`无法打开“${entry.name}”：路径可能已移动或应用已卸载`);
  }
}

function render(config: WorkspaceConfig) {
  currentConfig = config;
  root.dataset.layout = config.layout;
  root.dataset.material = config.material;
  root.dataset.background = String(config.material !== "none");
  root.style.setProperty("--ws-opacity", String(config.opacity / 100));
  root.style.setProperty("--ws-radius", `${config.radius}px`);
  root.style.setProperty("--ws-gap", `${config.gap}px`);
  root.style.setProperty("--ws-icon-size", `${config.iconSize}px`);
  head.hidden = !config.showTitle;
  titleEl.textContent = config.title;

  const fragment = document.createDocumentFragment();
  for (const entry of config.entries) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "workspace-entry";
    button.dataset.type = entry.type;
    button.dataset.invalid = String(!entry.target || (entry.type === "url" && !/^(https?:|mailto:|tel:|[a-z0-9-]+\.)/i.test(entry.target)));
    button.title = `${entry.name}\n${entry.target}`;
    button.setAttribute("aria-label", entry.name);
    button.append(iconFor(entry));
    const label = document.createElement("span");
    label.className = "workspace-entry-label";
    label.textContent = entry.name;
    button.append(label);
    button.addEventListener("click", () => void openEntry(entry));
    fragment.append(button);
  }
  entriesEl.replaceChildren(fragment);
  emptyEl.hidden = config.entries.length > 0;
}

async function main() {
  await widget.init({ saveAndRestoreLastRect: false, useThemes: false });
  const dpr = window.devicePixelRatio || 1;
  const screenOffset = window.screen as Screen & { availLeft?: number; availTop?: number };
  const availWidth = window.screen.availWidth || 1920;
  const availHeight = window.screen.availHeight || 1080;
  const left = (screenOffset.availLeft ?? 0) + Math.max(12, Math.min(28, availWidth - 320));
  const top = (screenOffset.availTop ?? 0) + Math.max(12, Math.min(188, availHeight - 260));
  const width = Math.max(240, Math.min(380, availWidth - 32));
  const height = Math.max(180, Math.min(292, availHeight - 32));
  await widget.setPosition({
    left: Math.round(left * dpr),
    top: Math.round(top * dpr),
    right: Math.round((left + width) * dpr),
    bottom: Math.round((top + height) * dpr),
  }).catch(() => undefined);
  const focusable = (enabled: boolean) => widget.window.setFocusable(enabled).catch(() => undefined);
  root.addEventListener("pointerenter", () => void focusable(true));
  root.addEventListener("pointerdown", () => void focusable(true));
  root.addEventListener("pointerleave", () => {
    if (!root.matches(":hover") && !root.contains(document.activeElement)) void focusable(false);
  });
  root.addEventListener("focusout", () => {
    window.setTimeout(() => {
      if (!root.matches(":hover") && !root.contains(document.activeElement)) void focusable(false);
    }, 80);
  });

  try {
    icons = await IconPackManager.create();
    await icons.onChange(scheduleRender);
  } catch {
    icons = null;
  }

  try {
    const settings = await Settings.getAsync();
    currentConfig = readConfig(settings);
    render(currentConfig);
    await Settings.onChange((next) => {
      currentConfig = readConfig(next);
      scheduleRender();
    });
  } catch (error) {
    console.warn("Workspace settings could not be read", error);
    currentConfig = normalizeConfig({});
    render(currentConfig);
    showStatus("工作区配置读取失败，已使用默认显示");
  }

  window.addEventListener("focus", scheduleRender);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) scheduleRender();
  });
  await widget.ready();
}

main().catch((error) => {
  console.error("Workspace widget failed", error);
  showStatus("工作区初始化失败");
});

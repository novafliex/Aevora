import { IconPackManager, invoke, SeelenCommand, Settings, Widget } from "@seelen-ui/lib";
import { convertFileSrc } from "@tauri-apps/api/core";

type EntryType = "app" | "folder" | "file" | "url";
type Layout = "grid" | "horizontal" | "vertical";
type Material = "glass" | "minimal" | "bare";

interface WorkspaceEntry {
  id: string;
  type: EntryType;
  name: string;
  target: string;
  umid?: string;
  iconPath?: string;
}

interface WorkspaceConfig {
  title: string;
  showTitle: boolean;
  hidden: boolean;
  slot?: number;
  signature?: boolean;
  columns?: number;
  symbol?: string;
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
const addEl = document.getElementById("workspace-add") as HTMLButtonElement;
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
  for (const [index, raw] of rawEntries.slice(0, 64).entries()) {
    if (!record(raw)) continue;
    const type = ENTRY_TYPES.includes(raw.type as EntryType) ? (raw.type as EntryType) : null;
    const target = cleanText(raw.target, 2048);
    if (!type || !target) continue;
    let id = cleanText(raw.id, 80) || "legacy-" + index;
    while (seen.has(id)) id += "-";
    seen.add(id);
    entries.push({
      id,
      type,
      target,
      name: cleanText(raw.name, 120) || fallbackName(type, target),
      iconPath: cleanText(raw.iconPath, 2048) || undefined,
      umid: cleanText(raw.umid, 512) || undefined,
    });
  }
  const rawMaterial = value.material;
  const material: Material = rawMaterial === "minimal" || rawMaterial === "solid"
    ? "minimal"
    : rawMaterial === "bare" || rawMaterial === "none"
    ? "bare"
    : value.background === false
    ? "bare"
    : "glass";
  return {
    title: cleanText(value.title, 60) || "工作区",
    showTitle: value.showTitle !== false,
    hidden: value.hidden === true,
    signature: value.signature === true,
    slot: typeof value.slot === "number" ? value.slot : undefined,
    columns: Math.max(0, Math.min(12, Math.round(Number(value.columns) || 0))),
    symbol: typeof value.symbol === "string" ? value.symbol.slice(0, 4) : "",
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
let iconsDirty = false;
let renderedEntries = "";
let renderedIds: Set<string> | undefined;

function scheduleRender() {
  if (renderQueued || document.hidden || currentConfig?.hidden) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    if (currentConfig && !currentConfig.hidden && !document.hidden) render(currentConfig);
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

const IMAGE_ICON_RE = /\.(ico|png|jpe?g|webp|gif|bmp)$/i;

function fallbackIcon(kind: EntryType): SVGSVGElement {
  return svgIcon(kind === "folder" ? "folder" : kind === "app" ? "app" : kind === "url" ? "url" : "file");
}

function iconFor(entry: WorkspaceEntry): HTMLElement {
  const box = document.createElement("span");
  box.className = "workspace-entry-icon";
  if (entry.iconPath && IMAGE_ICON_RE.test(entry.iconPath)) {
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.src = convertFileSrc(entry.iconPath);
    img.addEventListener("error", () => box.replaceChildren(fallbackIcon(entry.type)), { once: true });
    box.append(img);
    return box;
  }
  if (!entry.iconPath && entry.type === "url") {
    box.append(svgIcon("url"));
    return box;
  }
  const args = { path: entry.iconPath || entry.target, umid: entry.iconPath ? null : entry.umid ?? null };
  const icon = icons?.getIcon(args) ?? null;
  if (!icon) {
    const key = `${args.umid || ""}|${args.path}`;
    if (!requested.has(key)) {
      requested.add(key);
      IconPackManager.requestIconExtraction({ path: args.path, umid: args.umid ?? undefined }).catch(() => undefined);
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
      box.replaceChildren(fallbackIcon(entry.type));
    }, { once: true });
    box.append(img);
  } else {
    box.append(fallbackIcon(entry.type));
  }
  return box;
}

addEl.addEventListener("click", (event) => {
  event.stopPropagation();
  void (invoke as any)("trigger_widget", {
    payload: {
      id: "@seelen/settings",
      customArgs: { route: "/components#workspace-manager" },
    },
  }).catch(() => showStatus("无法打开工作区设置"));
});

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
  root.dataset.signature = config.signature ? String(config.slot) : "";
  root.dataset.material = config.material;
  root.dataset.background = String(config.material !== "bare");
  root.style.setProperty("--ws-opacity", String(config.opacity / 100));
  root.style.setProperty("--ws-radius", `${config.radius}px`);
  root.style.setProperty("--ws-gap", `${config.gap}px`);
  root.style.setProperty("--ws-icon-size", `${config.iconSize}px`);
  head.hidden = !config.showTitle;
  titleEl.textContent = config.title;
  head.dataset.symbol = config.symbol || "";
  root.dataset.tiles = String(Boolean(config.columns));
  root.dataset.columns = String(config.columns);
  entriesEl.style.gridTemplateColumns = config.columns && config.layout === "grid"
    ? `repeat(${config.columns}, minmax(0, 1fr))` : "";

  // Button handlers capture entries, not layout. Keep their focus and images
  // when only the title, opacity or grid changes.
  const key = JSON.stringify(config.entries);
  if (key === renderedEntries && !iconsDirty) return;
  const fragment = document.createDocumentFragment();
  for (const entry of config.entries) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "workspace-entry";
    button.dataset.type = entry.type;
    button.dataset.invalid = String(!entry.target || (entry.type === "url" && !/^(https?:|mailto:|tel:|[a-z0-9-]+\.)/i.test(entry.target)));
    button.title = `${entry.name}\n${entry.target}`;
    button.setAttribute("aria-label", entry.name);
    button.draggable = true;
    button.addEventListener("dragstart", event => {
      event.dataTransfer?.setData("application/x-aevora-entry", entry.id);
    });
    button.addEventListener("dragover", event => {
      if (event.dataTransfer?.types.includes("application/x-aevora-entry")) event.preventDefault();
    });
    button.addEventListener("drop", async event => {
      event.preventDefault();
      const id = event.dataTransfer?.getData("application/x-aevora-entry");
      const from = config.entries.findIndex(item => item.id === id);
      const to = config.entries.indexOf(entry);
      if (from < 0 || from === to || !instanceId) return;
      try {
        await (invoke as any)("aevora_workspace_move", {source: id, destination: entry.id});
      } catch {
        showStatus("排序保存失败，请在组件设置中调整顺序");
      }
    });
    button.append(iconFor(entry));
    const label = document.createElement("span");
    label.className = "workspace-entry-label";
    label.textContent = entry.name;
    button.append(label);
    button.addEventListener("click", () => void openEntry(entry));
    fragment.append(button);
  }
  // Reveal additions without moving the viewport on renames, reorders or icon refreshes.
  const previous = renderedIds;
  renderedIds = new Set(config.entries.map(entry => entry.id));
  entriesEl.replaceChildren(fragment);
  if (previous) {
    let added = config.entries.length - 1;
    while (added >= 0 && previous.has(config.entries[added]!.id)) added--;
    if (added >= 0) entriesEl.children[added]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  renderedEntries = key;
  iconsDirty = false;
  emptyEl.hidden = config.entries.length > 0;
}

async function main() {
  await widget.init({ saveAndRestoreLastRect: false, useThemes: false });
  const dpr = window.devicePixelRatio || 1;
  const screenOffset = window.screen as Screen & { availLeft?: number; availTop?: number };
  const availWidth = window.screen.availWidth || 1920;
  const availHeight = window.screen.availHeight || 1080;
  const initial = await Settings.getAsync();
  currentConfig = readConfig(initial);
  const { slot, columns, iconSize, gap } = currentConfig;
  const row = slot ?? Object.keys((initial.inner.byWidget as any)[WIDGET_ID]?.$instances ?? {}).sort().indexOf(instanceId ?? "");
  const inset = Math.max(12, Math.min(84, Math.round(availWidth * .055)));
  const step = Math.max(112, Math.min(164, Math.floor((availHeight - 268) / 2)));
  const span = Math.min(availWidth - inset * 2, (columns || 4) * (iconSize + 54 + gap) - gap + 10);
  const block = columns ? step - 6 : Math.min(292, availHeight - 32);
  const x = (screenOffset.availLeft ?? 0) + inset;
  const y = (screenOffset.availTop ?? 0) + Math.min(186, Math.max(152, availHeight - 2 * step - 100));
  const rows = Math.max(1, Math.floor((availHeight - 100 - (y - (screenOffset.availTop ?? 0))) / step));
  const left = Math.min(x + Math.floor(Math.max(0, row) / rows) * (span + 16), (screenOffset.availLeft ?? 0) + availWidth - span);
  const top = Math.min(y + (Math.max(0, row) % rows) * step, (screenOffset.availTop ?? 0) + availHeight - block - 85);
  // Match the native clock against full monitor bounds, independent of taskbar and DPI.
  const display = window.screen as Screen & { left?: number; top?: number };
  const unit = Math.min(display.width / 2560, display.height / 1440);
  const signature = currentConfig.signature && slot !== undefined && unit > 0;
  if (signature) {
    const x0 = (display.left ?? 0) + display.width * 153 / 2560 + Math.floor(slot / 3) * 630 * unit;
    const y0 = (display.top ?? 0) + display.height * 424 / 1440 + (slot % 3) * 239 * unit;
    root.style.zoom = String(1.5 * unit);
    await widget.setPosition({
      left: Math.round(x0 * dpr),
      top: Math.round(y0 * dpr),
      right: Math.round((x0 + 591 * unit) * dpr),
      bottom: Math.round((y0 + 192 * unit) * dpr),
    }).catch(() => undefined);
  } else {
    await widget.setPosition({
      left: Math.round(left * dpr),
      top: Math.round(top * dpr),
      right: Math.round((left + span) * dpr),
      bottom: Math.round((top + block) * dpr),
    }).catch(() => undefined);
  }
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
    await icons.onChange(() => {
      iconsDirty = true;
      scheduleRender();
    });
  } catch {
    icons = null;
  }

  try {
    render(currentConfig);
    let snapshot = JSON.stringify(currentConfig);
    await Settings.onChange((next) => {
      const nextConfig = readConfig(next);
      const incoming = JSON.stringify(nextConfig);
      if (incoming === snapshot) return;
      snapshot = incoming;
      const visibilityChanged = nextConfig.hidden !== currentConfig?.hidden;
      currentConfig = nextConfig;
      scheduleRender();
      if (visibilityChanged) {
        void (nextConfig.hidden ? widget.hide() : widget.show()).catch(() => undefined);
      }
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
  await widget.ready({ show: !currentConfig?.hidden });
}

main().catch((error) => {
  console.error("Workspace widget failed", error);
  showStatus("工作区初始化失败");
});

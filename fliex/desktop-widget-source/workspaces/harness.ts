import defaultDocument from "./default-workspaces.json";
import { normalizeConfig, type WorkspaceItem } from "./model.ts";
import type { ExternalDropHandlers, ScreenMetrics, WorkspacePlatform } from "./platform.ts";
import { WorkspaceUI } from "./ui.ts";
import "./index.css";
import "./harness.css";

const STORAGE_KEY = "aevora-workspaces-harness-config";
const BACKUP_KEY = "aevora-workspaces-harness-backup";

interface HarnessState {
  lastLaunch: { name: string; type: string; target: string } | null;
  lastLocation: string | null;
  lastRect: { left: number; top: number; right: number; bottom: number } | null;
  editing: boolean;
  dropHandlers: ExternalDropHandlers | null;
  extractCalls: number;
}

const state: HarnessState = {
  lastLaunch: null,
  lastLocation: null,
  lastRect: null,
  editing: false,
  dropHandlers: null,
  extractCalls: 0,
};

function fakeIcon(item: WorkspaceItem): string {
  // Simple deterministic data URL so tests can verify automatic icon extraction and caching.
  const label = encodeURIComponent((item.name || "?").slice(0, 1).toUpperCase());
  const color = item.type === "folder" ? "%23e6b450" : item.type === "file" ? "%2380c8ff" : "%237ad1a0";
  return `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' rx='12' fill='${color}'/><text x='24' y='32' font-size='24' font-family='Segoe UI' font-weight='600' text-anchor='middle' fill='%23181a20'>${label}</text></svg>`;
}

const root = document.getElementById("workspace-root")!;
const screenMetrics: ScreenMetrics = {
  width: 1600,
  height: 900,
  availLeft: 0,
  availTop: 0,
  availWidth: 1600,
  availHeight: 900,
  dpr: 1,
  zoom: 1,
};

const platform: WorkspacePlatform = {
  async readConfig() {
    return localStorage.getItem(STORAGE_KEY);
  },
  async writeConfig(content) {
    localStorage.setItem(STORAGE_KEY, content);
  },
  async writeBackup(content) {
    localStorage.setItem(BACKUP_KEY, content);
  },
  async openEntry(item) {
    state.lastLaunch = { name: item.name, type: item.type, target: item.target };
    console.log("[harness] launch", item.name, item.type, item.target);
  },
  async openLocation(path) {
    state.lastLocation = path;
    console.log("[harness] open location", path);
  },
  async extractIcon(item) {
    state.extractCalls += 1;
    if (item.type === "url" || item.type === "command") return null;
    return fakeIcon(item);
  },
  async setEditing(active) {
    state.editing = active;
  },
  async requestFocus() {},
  async setWindowRect(rect) {
    state.lastRect = rect;
    // Simulate the separate Tauri window positioned at this rectangle inside the 1600x900 stage.
    root.style.position = "fixed";
    root.style.left = `${rect.left}px`;
    root.style.top = `${rect.top}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
  },
  getScreen() {
    return screenMetrics;
  },
  async subscribeExternalDrop(handlers) {
    state.dropHandlers = handlers;
    return () => {
      state.dropHandlers = null;
    };
  },
  notify(message) {
    console.log("[harness]", message);
  },
};

const app = new WorkspaceUI(root, platform, normalizeConfig(defaultDocument));

function externalDrop(paths: string[], clientX: number, clientY: number) {
  state.dropHandlers?.onDrop(paths, clientX, clientY);
}

function externalHover(clientX: number, clientY: number) {
  state.dropHandlers?.onHover?.(clientX, clientY);
}

function externalLeave() {
  state.dropHandlers?.onLeave?.();
}

(window as any).__workspaceHarness = {
  state,
  app,
  externalDrop,
  externalHover,
  externalLeave,
  resetStorage() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(BACKUP_KEY);
    location.reload();
  },
};

await app.init();

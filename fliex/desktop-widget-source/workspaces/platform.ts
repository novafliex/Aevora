/**
 * Tauri adapter for the Workspaces widget. Everything Tauri-specific lives here; the UI only
 * talks to the `WorkspacePlatform` interface (a browser mock exists for automated UI tests).
 */
import { IconPackManager, invoke, SeelenCommand as C, Widget } from "@seelen-ui/lib";
import { SystrayIconAction } from "@seelen-ui/lib/types";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  buildLaunchSpec,
  cleanPath,
  LAUNCH_LOCK_MS,
  launchLockKey,
  matchingWindows,
  umidFromAppsFolder,
  type LaunchWindow,
} from "./launch.ts";
import type { WorkspaceItem } from "./model.ts";

export interface ScreenMetrics {
  width: number;
  height: number;
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  dpr: number;
  zoom: number;
}

export interface ExternalDropHandlers {
  onHover?: (physicalX: number, physicalY: number) => void;
  onDrop: (paths: string[], physicalX: number, physicalY: number) => void;
  onLeave?: () => void;
}

export interface WorkspacePlatform {
  readConfig(): Promise<string | null>;
  writeConfig(content: string): Promise<void>;
  writeBackup(content: string): Promise<void>;
  openEntry(item: WorkspaceItem): Promise<void>;
  openLocation(path: string): Promise<void>;
  extractIcon(item: WorkspaceItem): Promise<string | null>;
  setEditing(active: boolean): Promise<void>;
  requestFocus(): Promise<void>;
  setWindowRect(rect: { left: number; top: number; right: number; bottom: number }): Promise<void>;
  getScreen(): ScreenMetrics;
  subscribeExternalDrop(handlers: ExternalDropHandlers): Promise<() => void>;
  notify(message: string): void;
}

const pendingLaunches = new Map<string, number>();

function mapWindow(raw: any): LaunchWindow {
  return {
    ...raw,
    id: raw.id,
    appName: raw.appName || raw.app_name || "",
    title: raw.title || "",
    umid: raw.umid ?? null,
    processPath: raw.process?.path ?? raw.processPath ?? null,
    lastForegroundAt: Number(raw.lastForegroundAt ?? raw.last_foreground_at ?? 0),
  };
}

async function revealTrayApp(item: WorkspaceItem): Promise<boolean> {
  if (item.type !== "application") return false;
  const target = cleanPath(item.target).toLowerCase();
  if (!target.endsWith(".exe")) return false;
  const targetBase = target.split(/[\\/]/).pop();
  if (!targetBase) return false;
  try {
    const tray = (await invoke(C.GetSystemTrayIcons)) as Array<{
      sessionId: string;
      executablePath?: string;
    }>;
    const matches = tray.filter((icon) => {
      const exe = (icon.executablePath || "").toLowerCase();
      return exe.endsWith("\\" + targetBase) || exe.endsWith("/" + targetBase);
    });
    if (matches.length === 1) {
      await invoke(C.SendSystemTrayIconAction, {
        id: matches[0]!.sessionId,
        action: SystrayIconAction.LeftClick,
      });
      return true;
    }
  } catch (error) {
    console.warn("tray activation lookup failed", error);
  }
  return false;
}

export function createTauriPlatform(): WorkspacePlatform {
  const widget = Widget.self;
  const extractionCache = new Map<string, string>();

  return {
    async readConfig() {
      try {
        return (await invoke(C.ReadFile, { filename: "workspace.json" })) as string;
      } catch {
        return null;
      }
    },
    async writeConfig(content) {
      await invoke(C.WriteFile, { filename: "workspace.json", content });
    },
    async writeBackup(content) {
      try {
        await invoke(C.WriteFile, { filename: "workspace.json.bak", content });
      } catch (error) {
        console.warn("workspace backup failed", error);
      }
    },
    async openEntry(item) {
      if (item.type === "application") {
        try {
          const rawWindows = (await invoke(C.GetUserAppWindows)) as any[];
          const windows = Array.isArray(rawWindows) ? rawWindows.map(mapWindow) : [];
          const matches = matchingWindows(item, windows);
          if (matches.length) {
            pendingLaunches.delete(launchLockKey(item) || "");
            await invoke(C.WegToggleWindowState, { id: matches[0]!.id as string, wasFocused: false });
            return;
          }
        } catch (error) {
          console.warn("window lookup failed; falling back to launch", error);
        }
        if (await revealTrayApp(item)) return;
      }

      const key = launchLockKey(item);
      const now = Date.now();
      if (key) {
        const pendingUntil = pendingLaunches.get(key) || 0;
        if (pendingUntil > now) return;
        pendingLaunches.set(key, now + LAUNCH_LOCK_MS);
      }

      try {
        const spec = buildLaunchSpec(item);
        if (spec.kind === "open") {
          await invoke(C.OpenFile, { path: spec.target });
        } else {
          await invoke(C.Run, {
            program: spec.program,
            args: spec.args,
            workingDir: spec.workingDir,
            elevated: false,
          });
        }
      } catch (error) {
        if (key) pendingLaunches.delete(key);
        throw error;
      }
    },
    async openLocation(path) {
      await invoke(C.SelectFileOnExplorer, { path });
    },
    async extractIcon(item) {
      if (item.icon && !item.icon.startsWith("builtin:")) return item.icon;
      const cacheKey = `${item.type}:${item.target}`;
      if (extractionCache.has(cacheKey)) return extractionCache.get(cacheKey) || null;
      const target = cleanPath(item.target);
      const umid = umidFromAppsFolder(target);
      const args: { path?: string; umid?: string } = umid ? { umid } : { path: target };
      try {
        await IconPackManager.requestIconExtraction(args as any);
        for (let attempt = 0; attempt < 10; attempt++) {
          if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 90));
          const manager = await IconPackManager.create();
          const icon = manager.getIcon(args as any);
          const src = icon?.base || icon?.dark || icon?.light;
          if (src) {
            extractionCache.set(cacheKey, src);
            return src;
          }
        }
      } catch (error) {
        console.warn("icon extraction failed; using type glyph", error);
      }
      return null;
    },
    async setEditing(active) {
      await widget.window.setFocusable(active);
      if (active) {
        await invoke(C.RequestFocus).catch(() => {});
      }
    },
    async requestFocus() {
      await invoke(C.RequestFocus).catch(() => {});
    },
    async setWindowRect(rect) {
      await widget.setPosition(rect);
    },
    getScreen() {
      const w = screen.width || window.innerWidth || 1600;
      const h = screen.height || window.innerHeight || 900;
      return {
        width: w,
        height: h,
        availLeft: (screen as any).availLeft ?? 0,
        availTop: (screen as any).availTop ?? 0,
        availWidth: (screen as any).availWidth ?? w,
        availHeight: (screen as any).availHeight ?? h,
        dpr: window.devicePixelRatio || 1,
        zoom: Math.min(w / 1600, h / 900),
      };
    },
    async subscribeExternalDrop(handlers) {
      try {
        const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
          const payload = event.payload as any;
          if (payload.type === "enter" || payload.type === "over") {
            handlers.onHover?.(payload.position.x, payload.position.y);
          } else if (payload.type === "drop") {
            handlers.onDrop(payload.paths || [], payload.position.x, payload.position.y);
          } else if (payload.type === "leave") {
            handlers.onLeave?.();
          }
        });
        return unlisten;
      } catch (error) {
        console.warn("native drag-drop is unavailable", error);
        return () => {};
      }
    },
    notify(message) {
      console.info(`[workspaces] ${message}`);
    },
  };
}

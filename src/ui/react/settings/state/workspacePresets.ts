import { invoke, SeelenCommand } from "@seelen-ui/lib";
import type { StartMenuItem } from "@seelen-ui/lib/types";

import { settings } from "./mod.ts";
import { widgets } from "./resources.ts";
import { patchWidgetConfig, patchWidgetInstanceConfig } from "../modules/resources/Widget/application.ts";
import {
  defaultWorkspaceConfig,
  WORKSPACE_WIDGET_ID,
  type WorkspaceEntry,
} from "../modules/aevora/WorkspaceManager.tsx";

export type LayoutPreset = "signature" | "minimal";

const CORE_WIDGETS = ["@seelen/weg", "@seelen/fancy-toolbar"];
const OPTIONAL_WIDGETS = [
  "@local/aevora-workspace",
  "@local/aevora-notes",
  "@local/aevora-todo",
  "@local/aevora-calendar",
  "@local/aevora-performance",
  "@local/aevora-focus",
];

const APP_PREFERENCES: Array<{ pattern: RegExp; limit?: number }> = [
  { pattern: /microsoft edge|google chrome|firefox|浏览器|browser/i },
  { pattern: /文件资源管理器|file explorer|explorer/i },
  { pattern: /windows terminal|terminal|powershell|终端/i },
  { pattern: /visual studio code|vs code|vscode|cursor/i },
  { pattern: /记事本|notepad/i },
  { pattern: /设置|settings/i },
  { pattern: /计算器|calculator/i },
  { pattern: /微信|wechat/i },
  { pattern: /qq(?!music)/i },
  { pattern: /网易云音乐|qq音乐|qqmusic|cloudmusic/i },
  { pattern: /steam/i },
];

function excludeApp(name: string, target: string): boolean {
  const text = `${name} ${target}`.toLowerCase();
  return /uninstall|卸载|help|帮助|readme|文档|documentation|website|官网|feedback|反馈|repair|修复/.test(text);
}

async function discoverDefaultEntries(): Promise<WorkspaceEntry[]> {
  let items: StartMenuItem[] = [];
  try {
    items = (await invoke(SeelenCommand.GetStartMenuItems)) as StartMenuItem[];
  } catch (error) {
    console.warn("Failed to read Start Menu items for workspace preset", error);
    return [];
  }
  const entries: WorkspaceEntry[] = [];
  const used = new Set<string>();
  for (const preference of APP_PREFERENCES) {
    if (entries.length >= 6) break;
    const match = items.find((item) => {
      const target = item.target || item.path;
      if (!target || excludeApp(item.display_name, target)) return false;
      if (used.has(target.toLowerCase())) return false;
      return preference.pattern.test(`${item.display_name} ${target}`);
    });
    if (!match) continue;
    const target = match.target || match.path;
    used.add(target.toLowerCase());
    entries.push({
      id: crypto.randomUUID(),
      type: "app",
      name: match.display_name || target.split(/[\\/]/).pop() || "应用",
      target,
      umid: match.umid || undefined,
    });
  }
  return entries;
}

export async function applyLayoutPreset(preset: LayoutPreset): Promise<void> {
  if (preset === "minimal") {
    for (const id of OPTIONAL_WIDGETS) {
      if ((settings.value.byWidget as Record<string, any>)[id]?.enabled) {
        patchWidgetConfig(id as any, { enabled: false });
      }
    }
    for (const id of CORE_WIDGETS) {
      if (widgets.value.some((widget) => widget.id === id)) {
        patchWidgetConfig(id as any, { enabled: true });
      }
    }
    return;
  }

  for (const id of CORE_WIDGETS) {
    if (widgets.value.some((widget) => widget.id === id)) {
      patchWidgetConfig(id as any, { enabled: true });
    }
  }
  if (!widgets.value.some((widget) => widget.id === WORKSPACE_WIDGET_ID)) return;
  patchWidgetConfig(WORKSPACE_WIDGET_ID, { enabled: true });
  const root = settings.value.byWidget[WORKSPACE_WIDGET_ID] as { $instances?: Record<string, unknown> } | undefined;
  const existing = Object.keys(root?.$instances || {});
  if (existing.length > 0) return;
  const entries = await discoverDefaultEntries();
  patchWidgetInstanceConfig(WORKSPACE_WIDGET_ID, crypto.randomUUID(), {
    ...defaultWorkspaceConfig("常用"),
    entries,
  });
}

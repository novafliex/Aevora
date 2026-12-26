import { invoke, Widget } from "@seelen-ui/lib";
import defaultDocument from "./default-workspaces.json";
import { normalizeConfig } from "./model.ts";
import { createTauriPlatform } from "./platform.ts";
import { WorkspaceUI } from "./ui.ts";

const widget = Widget.self;
await widget.init({ saveAndRestoreLastRect: false, useThemes: false });

try {
  const raw = (await (invoke as any)("aevora_appearance_get")) as string;
  const data = JSON.parse(raw);
  const opacity = Math.min(100, Math.max(40, Number(data.glassOpacity ?? 100)));
  document.documentElement.style.setProperty("--aevora-glass", (opacity / 100).toFixed(3));
} catch {
  // appearance service unavailable: keep the default glass look
}

const root = document.getElementById("workspace-root") || document.body;
const app = new WorkspaceUI(
  root,
  createTauriPlatform(),
  normalizeConfig(defaultDocument),
);
await app.init();

// Keep a handle for diagnostics without exposing anything outside the widget webview.
(globalThis as any).__aevoraWorkspaces = app;

await widget.ready();

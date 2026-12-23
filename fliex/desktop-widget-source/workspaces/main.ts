import { Widget } from "@seelen-ui/lib";
import defaultDocument from "./default-workspaces.json";
import { normalizeConfig } from "./model.ts";
import { createTauriPlatform } from "./platform.ts";
import { WorkspaceUI } from "./ui.ts";

const widget = Widget.self;
await widget.init({ saveAndRestoreLastRect: false, useThemes: false });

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

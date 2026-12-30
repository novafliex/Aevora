import { mount } from "svelte";
import App from "./app.svelte";
import { Widget } from "@seelen-ui/lib";
import { bindPopupLifecycle } from "libs/ui/svelte/utils/popupLifecycle.ts";
import { loadQuickSettingsConfig } from "./config.svelte";

import "@seelen-ui/lib/styles/reset.css";

const root = document.getElementById("root")!;

const widget = Widget.getCurrent();
await widget.init({
  autoSizeByContent: root,
  closeOnHideDelayMs: 300_000,
});

bindPopupLifecycle(widget);
await loadQuickSettingsConfig();

mount(App, {
  target: root,
});

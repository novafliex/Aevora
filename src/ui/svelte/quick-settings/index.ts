import { mount } from "svelte";
import App from "./app.svelte";
import { Widget } from "@seelen-ui/lib";
import { loadQuickSettingsConfig } from "./config.svelte";

import "@seelen-ui/lib/styles/reset.css";

const root = document.getElementById("root")!;

const widget = Widget.getCurrent();
await widget.init({
  autoSizeByContent: root,
  closeOnHideDelayMs: 2000,
});

// Esc closes the popup immediately, complementing click-outside/focus-loss dismissal.
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    widget.hide().catch(console.error);
  }
});
await loadQuickSettingsConfig();

mount(App, {
  target: root,
});

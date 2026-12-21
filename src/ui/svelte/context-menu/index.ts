import { mount } from "svelte";
import App from "./app.svelte";
import { Widget } from "@seelen-ui/lib";
import "@seelen-ui/lib/styles/reset.css";

const root = document.getElementById("root")!;
await Widget.self.init({ autoSizeByContent: root, toggleOnTrigger: false });
mount(App, { target: root });

// The host queues trigger payloads until the widget is ready.
await Widget.self.ready({ show: false });

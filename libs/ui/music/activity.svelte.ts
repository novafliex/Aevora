import { listen } from "@tauri-apps/api/event";
import { Widget } from "@seelen-ui/lib";
import { onMount } from "svelte";
import { ActivitySubscriptions, mediaActivityAllowed } from "./activityLifecycle.ts";

let suspended = $state(false);
let hidden = $state(true);
let widgetVisible = $state(false);

const subscriptions = new ActivitySubscriptions(() => {
  let active = true;
  suspended = false;
  hidden = document.hidden;
  let stopWidget: (() => void) | undefined;
  try {
    const widget = Widget.getCurrent();
    widgetVisible = widget.visible;
    stopWidget = widget.onVisibilityChange((visible) => { widgetVisible = visible; });
  } catch {
    // A non-widget consumer can still track the document visibility.
    widgetVisible = true;
  }
  const off = listen<boolean>("fliex-suspended", (e) => {
    if (active) suspended = e.payload;
  }).catch((error) => {
    console.error(error);
    return () => {};
  });
  const update = () => { hidden = document.hidden; };
  document.addEventListener("visibilitychange", update);
  return () => {
    active = false;
    document.removeEventListener("visibilitychange", update);
    stopWidget?.();
    void off.then((fn) => fn()).catch(console.error);
  };
});

export function activity() {
  onMount(() => subscriptions.retain());
  return {
    get sleeping() { return suspended; },
    get active() { return mediaActivityAllowed(hidden, suspended, widgetVisible); },
  };
}

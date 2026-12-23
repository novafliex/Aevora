import { invoke, PluginList, SeelenCommand, SeelenEvent, Settings, subscribe, Widget } from "@seelen-ui/lib";
import type { UserAppWindowColors } from "@seelen-ui/lib/types";
import { lazyRune } from "libs/ui/svelte/utils";
import { policy } from "./policy.svelte";

export const currentMonitorId = Widget.getCurrent().decoded.monitorId!;

export const virtualDesktop = lazyRune(async () => {
  const initialDesktops = await invoke(SeelenCommand.StateGetVirtualDesktops);
  return initialDesktops.monitors[currentMonitorId];
});
subscribe(SeelenEvent.VirtualDesktopsChanged, (e) => {
  virtualDesktop.value = e.payload.monitors[currentMonitorId];
});

export const virtualDesktops = lazyRune(() => invoke(SeelenCommand.StateGetVirtualDesktops));
subscribe(SeelenEvent.VirtualDesktopsChanged, virtualDesktops.setByPayload);

export const monitors = lazyRune(() => invoke(SeelenCommand.SystemGetMonitors));
subscribe(SeelenEvent.SystemMonitorsChanged, monitors.setByPayload);

export const mousePos = lazyRune(() => invoke(SeelenCommand.GetMousePosition));

export const settings = lazyRune(() => Settings.getAsync());
Settings.onChange((s) => (settings.value = s));

export const interactables = lazyRune(() => invoke(SeelenCommand.GetUserAppWindows));
subscribe(SeelenEvent.UserAppWindowsChanged, interactables.setByPayload);

export const windowsColors = lazyRune<Record<string, UserAppWindowColors>>(
  () => invoke(SeelenCommand.GetUserAppWindowsColors),
);
subscribe(SeelenEvent.UserAppWindowsColorsChanged, windowsColors.setByPayload);

export const focused = lazyRune(() => invoke(SeelenCommand.GetFocusedApp));
subscribe(SeelenEvent.GlobalFocusChanged, focused.setByPayload);

export const widgetStatuses = lazyRune(() => invoke(SeelenCommand.DebugGetWidgetsStatuses));
subscribe(SeelenEvent.WidgetDebugInfoChanged, widgetStatuses.setByPayload);

export const toolbarItems = lazyRune(() => invoke(SeelenCommand.StateGetToolbarItems));

export const plugins = lazyRune(async () => (await PluginList.getAsync()).forCurrentWidget());
PluginList.onChange((list) => {
  plugins.value = list.forCurrentWidget();
});

await Promise.all([
  virtualDesktop.init(),
  virtualDesktops.init(),
  monitors.init(),
  mousePos.init(),
  settings.init(),
  interactables.init(),
  windowsColors.init(),
  focused.init(),
  widgetStatuses.init(),
  toolbarItems.init(),
  plugins.init(),
]);

// Subscribe after lazy runes are initialized, otherwise the first global mouse event can
// race the initial requests and throw "LazyRune was not initialized" on every startup.
subscribe(SeelenEvent.GlobalMouseMove, e => {
  const [x, y] = e.payload;
  // Reveal only near the physical work-area edge. Avoid a reactive mouse update
  // on every movement inside an ordinary window, and cover multi-monitor edges.
  const edge = 4 * (monitors.value[0]?.scaleFactor ?? 1);
  if (
    policy.value === "edge" ||
    monitors.value.some(m =>
      x >= m.rect.left && x <= m.rect.right &&
      (y <= m.rect.top + edge || y >= m.rect.bottom - 1 - edge)
    )
  ) {
    mousePos.setByPayload(e);
  }
});



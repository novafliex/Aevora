import { invoke, SeelenCommand, SeelenEvent, Settings, subscribe, Widget } from "@seelen-ui/lib";
import type { UserAppWindowColors } from "@seelen-ui/lib/types";
import { lazyRune } from "libs/ui/svelte/utils";
import { plugins } from "libs/ui/svelte/utils/widgetPlugins.svelte.ts";
import { indexStartMenu } from "../appManagement/appIdentity.ts";
import { observeDockWindows } from "../appManagement/launchOrActivate.ts";
import { watchStartMenuItems } from "../appManagement/startMenu.ts";

// Resolve shortcuts off the startup path. All Dock consumers use the same snapshot.
let menuIndex = $state.raw(indexStartMenu([]));
watchStartMenuItems((items) => {
  menuIndex = indexStartMenu(items);
});
export const startMenu = {
  get value() {
    return menuIndex;
  },
};

export const currentMonitorId = Widget.getCurrent().decoded.monitorId!;

export const virtualDesktops = lazyRune(() => invoke(SeelenCommand.StateGetVirtualDesktops));
subscribe(SeelenEvent.VirtualDesktopsChanged, virtualDesktops.setByPayload);

export const monitors = lazyRune(() => invoke(SeelenCommand.SystemGetMonitors));
subscribe(SeelenEvent.SystemMonitorsChanged, monitors.setByPayload);

// Load the tray alongside the other snapshots before reconciling tray-only apps.
export const trayItems = lazyRune(() => invoke(SeelenCommand.GetSystemTrayIcons).catch((error) => {
  console.error("Failed to read system tray icons", error);
  return [];
}));
subscribe(SeelenEvent.SystemTrayChanged, trayItems.setByPayload);

export const players = lazyRune(() => invoke(SeelenCommand.GetMediaSessions));
subscribe(SeelenEvent.MediaSessions, players.setByPayload);

export const notifications = lazyRune(() => invoke(SeelenCommand.GetNotifications));
subscribe(SeelenEvent.Notifications, notifications.setByPayload);

export const mousePos = lazyRune(async () => {
  const [x, y] = await invoke(SeelenCommand.GetMousePosition);
  return { x, y };
});

export const settings = lazyRune(() => Settings.getAsync());
Settings.onChange((s) => (settings.value = s));

export const selfWinId = lazyRune(() => invoke(SeelenCommand.GetSelfWindowId));

export const interactables = lazyRune(() => invoke(SeelenCommand.GetUserAppWindows));
subscribe(SeelenEvent.UserAppWindowsChanged, (event) => {
  interactables.setByPayload(event);
  observeDockWindows(event.payload, startMenu.value);
});

export const windowsColors = lazyRune<Record<string, UserAppWindowColors>>(
  () => invoke(SeelenCommand.GetUserAppWindowsColors),
);
subscribe(SeelenEvent.UserAppWindowsColorsChanged, windowsColors.setByPayload);

export const focused = lazyRune(() => invoke(SeelenCommand.GetFocusedApp));

export const widgetStatuses = lazyRune(() => invoke(SeelenCommand.DebugGetWidgetsStatuses));
subscribe(SeelenEvent.WidgetDebugInfoChanged, widgetStatuses.setByPayload);

export const wegItems = lazyRune(() => invoke(SeelenCommand.StateGetWegItems));

export { plugins };

await Promise.all([
  virtualDesktops.init(),
  monitors.init(),
  trayItems.init(),
  players.init(),
  notifications.init(),
  mousePos.init(),
  settings.init(),
  selfWinId.init(),
  interactables.init(),
  windowsColors.init(),
  focused.init(),
  widgetStatuses.init(),
  wegItems.init(),
  plugins.init(),
]);

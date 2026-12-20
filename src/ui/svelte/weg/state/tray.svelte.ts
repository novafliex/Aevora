import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import type { SysTrayIcon } from "@seelen-ui/lib/types";
import { lazyRune } from "libs/ui/svelte/utils";
import type { AppOrFileWegItem } from "../types.ts";
import { itemKeys } from "../appManagement/appIdentity.ts";
import { getStartMenuItems } from "../appManagement/startMenu.ts";

/**
 * Applications that keep running without any window register a system tray icon
 * (WeChat, QQ Music, remote control tools...). The tray list is pushed by the backend on
 * every change, so no process enumeration or polling is needed to know they are alive.
 */
const trayItems = lazyRune<SysTrayIcon[]>(() => invoke(SeelenCommand.GetSystemTrayIcons));
subscribe(SeelenEvent.SystemTrayChanged, trayItems.setByPayload);
trayItems.init();
let resolvedStartMenu = $state<Parameters<typeof itemKeys>[1]>([]);
getStartMenuItems().then(items => { resolvedStartMenu = items; });

/** The shell owns tray icons but is only "running" for the user when it has a window. */
const NOT_USER_APPS = new Set(["c:/windows/explorer.exe"]);

/** Whether the application of `item` is alive in the background, without an open window. */
export function getAppTrayIcons(item: AppOrFileWegItem, startMenu: Parameters<typeof itemKeys>[1] = resolvedStartMenu) {
  const keys = itemKeys(item, startMenu);
  return trayItems.value.filter((icon) => {
    const executable = (icon.executablePath || "").toString().trim().toLowerCase().replaceAll("\\", "/");
    return !!executable && !NOT_USER_APPS.has(executable) && keys.has(`exe:${executable}`);
  });
}

export function isRunningInTray(item: AppOrFileWegItem, startMenu?: Parameters<typeof itemKeys>[1]) {
  return getAppTrayIcons(item, startMenu).length > 0;
}

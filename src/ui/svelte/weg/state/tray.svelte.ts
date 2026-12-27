import type { SysTrayIcon } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";
import { itemKeys } from "../appManagement/appIdentity.ts";
import { startMenu, trayItems } from "./getters.svelte.ts";

/** The shell owns tray icons but is only "running" for the user when it has a window. */
const NOT_USER_APPS = new Set(["c:/windows/explorer.exe"]);

// Normalize once per tray update, retaining the shell's order for menus and activation.
const trayEntries = $derived.by(() => {
  const entries: Array<{ key: string; icon: SysTrayIcon }> = [];
  for (const icon of trayItems.value) {
    const executable = (icon.executablePath || "").toString().trim().toLowerCase().replaceAll("\\", "/");
    if (executable && !NOT_USER_APPS.has(executable)) entries.push({ key: `exe:${executable}`, icon });
  }
  return entries;
});

export function getAppTrayIcons(item: AppOrFileWegItem) {
  const keys = itemKeys(item, startMenu.value);
  return trayEntries.filter(({ key }) => keys.has(key)).map(({ icon }) => icon);
}

export function isRunningInTray(item: AppOrFileWegItem) {
  const keys = itemKeys(item, startMenu.value);
  return trayEntries.some(({ key }) => keys.has(key));
}

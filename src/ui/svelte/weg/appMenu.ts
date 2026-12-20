import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
import {
  type Alignment,
  type ContextMenu,
  type ContextMenuItem,
  JumpListCategoryKind,
  SystrayIconAction,
  type UserAppWindow,
  type WidgetId,
} from "@seelen-ui/lib/types";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { AppOrFileWegItem } from "./types.ts";
import { dockStateActions } from "./state/items.svelte.ts";
import { fullSettings } from "./state/settings.svelte.ts";
import { jumpListsState } from "./state/jumpLists.ts";
import { getAppTrayIcons, isRunningInTray } from "./state/tray.svelte.ts";
import { activateWindow, launchOrActivate, mostRecentWindow, supportsNewWindow } from "./appManagement/launchOrActivate.ts";
import { launchItem } from "./appManagement/launch.ts";
import { iconPackManager } from "libs/ui/svelte/components/Icon/index.ts";
import { prefersDarkColorScheme } from "libs/ui/svelte/runes/DarkMode.svelte.ts";

const identifier = crypto.randomUUID();
const onAppMenuClick = "weg::app_menu_click";

interface MenuArgs {
  t: (key: string) => string;
  item: AppOrFileWegItem;
  windows: UserAppWindow[];
  alignX?: Alignment;
  alignY?: Alignment;
}

let current: MenuArgs | null = null;

Widget.self.webview.listen(onAppMenuClick, ({ payload }) => {
  const { key, value } = payload as { key: string; value?: string };
  if (!current) return;
  const args = current;
  const { item, windows } = args;

  if (key === "unpin") {
    if (windows.length || isRunningInTray(item)) {
      dockStateActions.unpinApp(item.id);
    } else {
      dockStateActions.remove(item.id);
    }
  } else if (key === "pin") {
    dockStateActions.pinApp(item.id);
  } else if (key === "activate") {
    launchOrActivate(item, windows, getAppTrayIcons(item)).catch(console.error);
  } else if (key === "tray_menu") {
    const icon = getAppTrayIcons(item).find(icon => icon.sessionId === value);
    if (icon) invoke(SeelenCommand.SendSystemTrayIconAction, {
      id: icon.sessionId, action: SystrayIconAction.RightClick,
    }).catch(console.error);
  } else if (key === "new_window") {
    launchItem(item, false).catch(console.error);
  } else if (key === "window") {
    const window = windows.find((w) => w.id === value);
    if (window) activateWindow(window).catch(console.error);
  } else if (key === "minimize") {
    windows.forEach((w) => {
      if (!w.isIconic) invoke(SeelenCommand.WegToggleWindowState, { id: w.id, wasFocused: true });
    });
  } else if (key === "close_window") {
    const window = mostRecentWindow(windows);
    if (window) invoke(SeelenCommand.WegCloseApp, { id: window.id }).catch(console.error);
  } else if (key === "quit") {
    // Normal quit: asks every window to close, so the application can save its state.
    windows.forEach((w) => invoke(SeelenCommand.WegCloseApp, { id: w.id }).catch(console.error));
  } else if (key === "open_location") {
    invoke(SeelenCommand.SelectFileOnExplorer, { path: item.path });
  } else if (key === "run_as") {
    launchItem(item, true);
  } else if (key === "copy_hwnd") {
    navigator.clipboard.writeText(JSON.stringify(windows.map((w) => w.id.split("_")[0])));
  } else if (key === "close") {
    windows.forEach((w) => invoke(SeelenCommand.WegCloseApp, { id: w.id }));
  } else if (key === "kill") {
    windows.forEach((w) => invoke(SeelenCommand.WegKillApp, { id: w.id }));
  } else if (key === "edit_app_icon") {
    const entry = iconPackManager.value.getIconEntry({ path: item.path, umid: item.umid });
    invoke(SeelenCommand.TriggerWidget, {
      payload: {
        id: "@seelen/icon-editor" as WidgetId,
        customArgs: { entry },
      },
    });
  } else if (key === "jump_list_launch") {
    invoke(SeelenCommand.LaunchJumpListEntry, { entryId: value! }).catch(console.error);
  } else if (key === "jump_list_remove") {
    invoke(SeelenCommand.RemoveJumpListEntry, { entryId: value! })
      .then(() => refreshOpenMenu(args))
      .catch(console.error);
  } else if (key === "jump_list_pin" || key === "jump_list_unpin") {
    invoke(SeelenCommand.SetJumpListEntryPinned, {
      entryId: value!,
      pinned: key === "jump_list_pin",
    })
      .then(() => refreshOpenMenu(args))
      .catch(console.error);
  }
});

/** Secondary actions keep the menu open: trigger it again once its Jump List is reloaded. */
async function refreshOpenMenu(args: MenuArgs) {
  await jumpListsState.reload(args.item);
  openUserApplicationContextMenu(args);
}

export function openUserApplicationContextMenu(args: MenuArgs) {
  current = args;
  invoke(SeelenCommand.TriggerContextMenu, {
    menu: buildUserApplicationContextMenu(args),
    forwardTo: null,
  }).catch(console.error);
}

function buildUserApplicationContextMenu({ t, item, windows, alignX, alignY }: MenuArgs): ContextMenu {
  const items: ContextMenuItem[] = [];
  const trayIcons = getAppTrayIcons(item);

  for (const category of jumpListsState.get(item)?.categories ?? []) {
    if (!category.items.length) continue;
    items.push({ type: "Header", label: category.title || t(JUMP_LIST_LABELS[category.kind]) });
    // long lists make the menu unusable, the rest stays available on the native taskbar
    for (const entry of category.items.slice(0, 5)) {
      items.push({
        type: "Item",
        key: "jump_list_launch",
        value: entry.id,
        icon: entry.iconPath ? convertFileSrc(entry.iconPath) : JUMP_LIST_ICONS[category.kind],
        label: entry.title,
        tooltip: entry.description || entry.targetPath || entry.title,
        callbackEvent: onAppMenuClick,
        // like the native taskbar: every destination can be pinned / unpinned, tasks can't
        secondaryAction: category.kind !== JumpListCategoryKind.Tasks
          ? category.kind === JumpListCategoryKind.Pinned
            ? {
              key: "jump_list_unpin",
              value: entry.id,
              icon: "RiUnpinLine",
              tooltip: t("app_menu.jump_list_unpin"),
              callbackEvent: onAppMenuClick,
            }
            : {
              key: "jump_list_pin",
              value: entry.id,
              icon: "RiPushpinLine",
              tooltip: t("app_menu.jump_list_pin"),
              callbackEvent: onAppMenuClick,
            }
          : null,
      });
    }
  }
  if (items.length) {
    items.push({ type: "Separator" });
  }

  const foundIcon = iconPackManager.value.getIcon({ path: item.path, umid: item.umid });
  const iconSrc = (prefersDarkColorScheme.value ? foundIcon?.dark : foundIcon?.light) || foundIcon?.base;
  const entry = (key: string, label: string, icon?: string | null, value?: string) => ({
    type: "Item" as const,
    key,
    value,
    icon,
    label,
    callbackEvent: onAppMenuClick,
  });

  items.push(entry("activate", t("app_menu.activate"), iconSrc ?? "IoOpenOutline"));

  if (supportsNewWindow(item)) {
    items.push(entry("new_window", t("app_menu.new_window"), "IoDuplicateOutline"));
  }

  if (windows.length > 1) {
    items.push({
      type: "Submenu",
      identifier: crypto.randomUUID(),
      icon: "IoAppsOutline",
      label: t("app_menu.show_windows"),
      items: windows
        .toSorted((a, b) => b.lastForegroundAt - a.lastForegroundAt)
        .map((w) => ({
          type: "Item" as const,
          key: "window",
          value: w.id,
          label: w.title || item.displayName,
          callbackEvent: onAppMenuClick,
        })),
    });
  }

  if (windows.length) {
    items.push(entry("minimize", t("app_menu.minimize"), "IoRemoveOutline"));
    items.push(entry("close_window", t("app_menu.close_window"), "BiWindowClose"));
    items.push({ ...entry("quit", t(trayIcons.length ? "app_menu.close_all_windows" : "app_menu.quit"), "IoLogOutOutline"), danger: true });
  }
  for (const icon of trayIcons) {
    items.push(entry("tray_menu", t("app_menu.tray_menu"), "IoEllipsisHorizontal", icon.sessionId));
  }

  if (!item.preventPinning) {
    items.push({ type: "Separator" });
    if (item.pinned) {
      items.push(entry("unpin", t("app_menu.unpin"), "RiUnpinLine"));
    } else {
      items.push(entry("pin", t("app_menu.pin"), "RiPushpinLine"));
    }
  }

  items.push({ type: "Separator" });

  items.push(
    {
      type: "Item",
      key: "run_as",
      icon: "MdOutlineAdminPanelSettings",
      label: t("app_menu.run_as"),
      callbackEvent: onAppMenuClick,
    },
    {
      type: "Item",
      key: "open_location",
      icon: "MdOutlineMyLocation",
      label: t("app_menu.open_file_location"),
      callbackEvent: onAppMenuClick,
    },
    {
      type: "Item",
      key: "edit_app_icon",
      icon: "RiEditBoxLine",
      label: t("app_menu.edit_app_icon"),
      callbackEvent: onAppMenuClick,
    },
  );

  if (windows.length) {
    items.push({ type: "Separator" });

    if (fullSettings.value.devTools) {
      items.push({
        type: "Item",
        key: "copy_hwnd",
        icon: "AiOutlineCopy",
        label: t("app_menu.copy_handles"),
        callbackEvent: onAppMenuClick,
      });
    }

    const settings = fullSettings.value.byWidget["@seelen/weg"];
    if (settings.showEndTask) {
      items.push({
        type: "Item",
        key: "kill",
        icon: "MdOutlineDangerous",
        label: windows.length > 1 ? t("app_menu.kill_multiple") : t("app_menu.kill"),
        callbackEvent: onAppMenuClick,
        danger: true,
      });
    }
  }

  return { identifier, items, alignX, alignY };
}

const JUMP_LIST_LABELS: Record<JumpListCategoryKind, string> = {
  [JumpListCategoryKind.Pinned]: "app_menu.jump_list_pinned",
  [JumpListCategoryKind.Recent]: "app_menu.jump_list_recent",
  [JumpListCategoryKind.Frequent]: "app_menu.jump_list_frequent",
  [JumpListCategoryKind.Tasks]: "app_menu.jump_list_tasks",
  [JumpListCategoryKind.Custom]: "app_menu.jump_list_tasks",
};

const JUMP_LIST_ICONS: Record<JumpListCategoryKind, string> = {
  [JumpListCategoryKind.Pinned]: "RiPushpinLine",
  [JumpListCategoryKind.Recent]: "IoTimeOutline",
  [JumpListCategoryKind.Frequent]: "IoTimeOutline",
  [JumpListCategoryKind.Tasks]: "IoFlashOutline",
  [JumpListCategoryKind.Custom]: "IoDocumentOutline",
};

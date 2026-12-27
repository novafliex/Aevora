import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
import { dialog } from "@seelen-ui/lib/tauri";
import type {
  ContextMenu,
  ContextMenuCallbackPayload,
  ContextMenuItem,
  PluginId,
  WidgetId,
} from "@seelen-ui/lib/types";
import { getResourceText } from "libs/ui/react/utils/index.ts";
import { locale } from "./i18n/index.ts";
import { dockCapacity } from "./state/capacity.svelte.ts";
import { ANIMATION_OPTIONS, HOVER_SCALE_OPTIONS, MAX_VISIBLE_OPTIONS, WIDTH_OPTIONS } from "./appManagement/capacity.ts";
import { dockState, dockStateActions } from "./state/items.svelte.ts";
import { isHorizontalDock } from "./state/settings.svelte.ts";
import { plugins } from "./state/getters.svelte.ts";

const MENU_ID = crypto.randomUUID();
const PLUGINS_SUBMENU_ID = crypto.randomUUID();
const WIDTH_SUBMENU_ID = crypto.randomUUID();
const MAX_VISIBLE_SUBMENU_ID = crypto.randomUUID();
const ANIMATION_SUBMENU_ID = crypto.randomUUID();
const HOVER_SCALE_SUBMENU_ID = crypto.randomUUID();

const MENU_EVENT = "weg::bar_menu_click";
const PLUGINS_SUBMENU_EVENT = "weg::toggle_plugin";

let _t: (key: string) => string = (key) => key;

async function handleBarMenuClick({ key, checked, value }: ContextMenuCallbackPayload) {
  if (key.startsWith("dock-width-")) {
    dockCapacity.setPercent(Number(key.slice("dock-width-".length)));
    return;
  }
  if (key.startsWith("dock-max-visible-")) {
    dockCapacity.setMaxVisible(Number(key.slice("dock-max-visible-".length)));
    return;
  }
  if (key.startsWith("dock-animation-")) {
    dockCapacity.setAnimationMode(key.slice("dock-animation-".length));
    return;
  }
  if (key.startsWith("dock-hover-scale-")) {
    dockCapacity.setHoverScale(Number(key.slice("dock-hover-scale-".length)));
    return;
  }
  if (key === "dock-stack-windows") {
    dockCapacity.setStackWindows(!dockCapacity.stackWindows);
    return;
  }
  switch (key) {
    case "add-separator":
      dockStateActions.addSeparatorNear(value as { x: number; y: number });
      break;
    case "show-media-module":
      dockStateActions.addMediaModule();
      break;
    case "toggle-media-module":
      if (checked) {
        dockStateActions.addMediaModule();
      } else {
        dockStateActions.removeMediaModule();
      }

      break;
    case "reorder":
      dockState.state = {
        ...dockState.state,
        isReorderDisabled: !dockState.isReorderDisabled,
      };
      break;
    case "task_manager":
      invoke(SeelenCommand.OpenFile, { path: "Taskmgr.exe" });
      break;
    case "settings":
      invoke(SeelenCommand.TriggerWidget, {
        payload: { id: "@seelen/settings" as WidgetId },
      });
      break;
    case "add-item": {
      const files = await dialog.open({
        title: _t("taskbar_menu.add_file"),
        multiple: true,
        filters: [
          { name: "lnk", extensions: ["lnk"] },
          { name: "*", extensions: ["*"] },
        ],
      });
      for (const path of files || []) {
        await invoke(SeelenCommand.WegPinItem, { path });
      }
      break;
    }
  }
}

Widget.self.webview.listen<ContextMenuCallbackPayload>(MENU_EVENT, ({ payload }) => {
  handleBarMenuClick(payload);
});

Widget.self.webview.listen<ContextMenuCallbackPayload>(PLUGINS_SUBMENU_EVENT, ({ payload }) => {
  const { key, checked } = payload;
  if (checked) {
    dockStateActions.addPlugin(key as PluginId);
  } else {
    dockStateActions.removePlugin(key as PluginId);
  }
});

export function getSeelenWegMenu(
  t: (key: string) => string,
  cursor: { x: number; y: number },
): ContextMenu {
  _t = t;
  const { isReorderDisabled } = dockState;
  const language = locale.value;
  let hasMedia = false;
  const addedPlugins = new Set<PluginId>();
  for (const item of dockState.items) {
    if (item.type === "Media") hasMedia = true;
    if (item.type === "Plugin") addedPlugins.add(item.plugin);
  }

  const pluginList = [
    {
      type: "Item",
      key: "toggle-media-module",
      icon: "PiMusicNotesPlusFill",
      label: t("taskbar_menu.media"),
      callbackEvent: MENU_EVENT,
      checked: hasMedia,
    },
    ...plugins.value.map((plugin) => ({
      type: "Item",
      key: plugin.id,
      label: getResourceText(plugin.metadata.displayName, language),
      icon: plugin.icon,
      callbackEvent: PLUGINS_SUBMENU_EVENT,
      checked: addedPlugins.has(plugin.id),
    })),
  ].toSorted((p1, p2) => p1.label.localeCompare(p2.label)) as ContextMenuItem[];

  return {
    identifier: MENU_ID,
    items: [
      ...(!hasMedia ? [{
        type: "Item" as const,
        key: "show-media-module",
        icon: "PiMusicNotesPlusFill",
        label: t("taskbar_menu.show_media"),
        callbackEvent: MENU_EVENT,
      }] : []),
      {
        type: "Submenu",
        icon: "CgExtensionAdd",
        label: t("taskbar_menu.modules"),
        identifier: PLUGINS_SUBMENU_ID,
        items: pluginList,
      },
      ...(isHorizontalDock() ? [
        {
          type: "Submenu" as const, icon: "IoResizeOutline", identifier: WIDTH_SUBMENU_ID,
          label: t("taskbar_menu.maximum_width"),
          items: WIDTH_OPTIONS.map(percent => ({
            type: "Item" as const, key: "dock-width-" + percent, label: percent + "%",
            checked: dockCapacity.percent === percent, callbackEvent: MENU_EVENT,
          })),
        },
        {
          type: "Submenu" as const, icon: "TbApps", identifier: MAX_VISIBLE_SUBMENU_ID,
          label: t("taskbar_menu.maximum_visible"),
          items: MAX_VISIBLE_OPTIONS.map(limit => ({
            type: "Item" as const, key: "dock-max-visible-" + limit, label: String(limit),
            checked: dockCapacity.maxVisible === limit, callbackEvent: MENU_EVENT,
          })),
        },
        {
          type: "Submenu" as const, icon: "TbSparkles", identifier: ANIMATION_SUBMENU_ID,
          label: t("taskbar_menu.animation"),
          items: ANIMATION_OPTIONS.map(mode => ({
            type: "Item" as const, key: "dock-animation-" + mode,
            label: t("taskbar_menu.animation_" + mode),
            checked: dockCapacity.animationMode === mode, callbackEvent: MENU_EVENT,
          })),
        },
        {
          type: "Submenu" as const, icon: "TbZoomIn", identifier: HOVER_SCALE_SUBMENU_ID,
          label: t("taskbar_menu.hover_scale"),
          items: HOVER_SCALE_OPTIONS.map(scale => ({
            type: "Item" as const, key: "dock-hover-scale-" + scale,
            label: scale.toFixed(1) + "×",
            checked: dockCapacity.hoverScale === scale, callbackEvent: MENU_EVENT,
          })),
        },
        {
          type: "Item" as const, key: "dock-stack-windows", icon: "TbStack2",
          label: t("taskbar_menu.stack_windows"),
          checked: dockCapacity.stackWindows, callbackEvent: MENU_EVENT,
        },
      ] : []),
      { type: "Separator" },
      {
        type: "Item",
        key: "add-item",
        icon: "RiFileAddLine",
        label: t("taskbar_menu.add_file"),
        callbackEvent: MENU_EVENT,
      },
      {
        type: "Item",
        key: "add-separator",
        icon: isHorizontalDock() ? "LuSeparatorVertical" : "LuSeparatorHorizontal",
        label: t("taskbar_menu.add_separator"),
        value: cursor,
        callbackEvent: MENU_EVENT,
      },
      { type: "Separator" },
      {
        type: "Item",
        key: "reorder",
        icon: isReorderDisabled ? "CgLockUnlock" : "CgLock",
        label: t(
          isReorderDisabled ? "context_menu.reorder_enable" : "context_menu.reorder_disable",
        ),
        callbackEvent: MENU_EVENT,
      },
      {
        type: "Item",
        key: "task_manager",
        icon: "PiChartLineFill",
        label: t("taskbar_menu.task_manager"),
        callbackEvent: MENU_EVENT,
      },
      {
        type: "Item",
        key: "settings",
        icon: "RiSettings4Fill",
        label: t("taskbar_menu.settings"),
        callbackEvent: MENU_EVENT,
      },
    ],
  };
}

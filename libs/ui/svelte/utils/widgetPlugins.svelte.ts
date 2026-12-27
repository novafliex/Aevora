import { PluginList } from "@seelen-ui/lib";
import type { Plugin, PluginId } from "@seelen-ui/lib/types";
import { lazyRune } from "./LazyRune.svelte.ts";

function indexPlugins(list: PluginList) {
  const ordered = list.forCurrentWidget();
  const byId = new Map<PluginId, Plugin>();
  for (const plugin of ordered) {
    // Match Array.find when two resources declare the same ID.
    if (!byId.has(plugin.id)) byId.set(plugin.id, plugin);
  }
  return { ordered, byId };
}

const snapshot = lazyRune(async () => indexPlugins(await PluginList.getAsync()));
PluginList.onChange((list) => {
  snapshot.value = indexPlugins(list);
});

class WidgetPlugins {
  init() {
    return snapshot.init();
  }

  get value() {
    return snapshot.value.ordered;
  }

  get byId(): ReadonlyMap<PluginId, Plugin> {
    return snapshot.value.byId;
  }
}

export const plugins = new WidgetPlugins();

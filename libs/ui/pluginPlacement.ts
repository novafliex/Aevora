import type { PluginId, ToolbarItem2, ToolbarState, WegItem, WegItems } from "@seelen-ui/lib/types";

export const positions = ["left", "center", "right"] as const;
export type Placement = typeof positions[number];

export function pluginPositions(state: ToolbarState | WegItems) {
  const result = new Map<PluginId, Placement>();
  for (const side of positions) {
    for (const item of state[side]) {
      if (typeof item === "string") result.set(item, side);
      else if ("type" in item && item.type === "Plugin") result.set(item.plugin, side);
    }
  }
  return result;
}

// Apply only the saved plugin edit to the live host, retaining pending changes
// such as a newly pinned item or a running app that is not on disk yet.
export function placeInHost<T extends WegItem | ToolbarItem2>(
  items: T[],
  matches: (item: T) => boolean,
  side: string | null,
  value: T,
): T[] {
  const remaining = items.filter((item) => !matches(item));
  if (side === null) return remaining.length === items.length ? items : remaining;
  const boundary = side === "left" ? "hardcoded-separator-1" : "hardcoded-separator-2";
  const index = side === "right" ? remaining.length : remaining.findIndex((item) =>
    typeof item !== "string" && item.id === boundary
  );
  if (index < 0) return items;
  remaining.splice(index, 0, value);
  return remaining;
}

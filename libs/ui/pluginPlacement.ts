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
  if (side !== null && side !== "left" && side !== "center" && side !== "right") return items;
  // The backend keeps the first matching plugin already in the destination
  // group. Mirror that behavior so repeated edits/replayed events cannot move
  // a user's existing plugin to the end of the group or schedule a needless save.
  if (side !== null) {
    const separatorIndex = (id: string) => items.findIndex((item) => typeof item !== "string" && item.id === id);
    const left = separatorIndex("hardcoded-separator-1");
    const right = separatorIndex("hardcoded-separator-2");
    if (left >= 0 && right > left) {
      const start = side === "left" ? 0 : side === "center" ? left + 1 : right + 1;
      const end = side === "left" ? left : side === "center" ? right : items.length;
      const keep = items.findIndex((item, i) => i >= start && i < end && matches(item));
      if (keep >= 0) {
        const kept = items[keep]!;
        // A dock move can carry a canonical ID from the backend; preserve the
        // slot but reconcile that ID if this monitor had a stale duplicate.
        const sameKey = kept === value || (typeof kept !== "string" && typeof value !== "string" && kept.id === value.id);
        const patched = items.flatMap((item, i) => i === keep ? [sameKey ? item : value] : matches(item) ? [] : [item]);
        return sameKey && patched.length === items.length ? items : patched;
      }
    }
  }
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

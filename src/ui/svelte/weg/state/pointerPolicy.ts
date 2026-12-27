import { HideMode } from "@seelen-ui/lib/types";

/** The always-visible Dock has no edge-reveal or hidden hit band to track. */
export function needsDockGlobalPointer(hideMode: HideMode): boolean {
  return hideMode === HideMode.Always || hideMode === HideMode.OnOverlap;
}

import { invoke, SeelenCommand } from "@seelen-ui/lib";
import type { StartMenuItem } from "@seelen-ui/lib/types";

let startMenuPromise: Promise<StartMenuItem[]> | null = null;

/** Start Menu entries, resolved once and cached for the life of the widget. */
export function getStartMenuItems(): Promise<StartMenuItem[]> {
  if (!startMenuPromise) {
    startMenuPromise = invoke(SeelenCommand.GetStartMenuItems).catch((error) => {
      console.error("Failed to read the Start Menu, shortcuts will not be resolved", error);
      startMenuPromise = null;
      return [];
    });
  }
  return startMenuPromise;
}

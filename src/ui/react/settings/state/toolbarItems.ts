import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { message } from "antd";
import { signal } from "@preact/signals";
import type { PluginId, ToolbarItem2, ToolbarState } from "@seelen-ui/lib/types";

const EMPTY: ToolbarState = { isReorderDisabled: false, left: [], center: [], right: [] };
export const toolbarLayout = signal<ToolbarState>(EMPTY);
export const toolbarLayoutLoaded = signal(false);

let writeTail: Promise<void> = Promise.resolve();

export function toolbarItemId(item: ToolbarItem2): string {
  return typeof item === "string" ? item : item.id;
}

export async function loadToolbarLayout(): Promise<void> {
  try {
    toolbarLayout.value = await invoke(SeelenCommand.StateGetToolbarItems);
  } catch (error) {
    console.error("Failed to load toolbar items", error);
  } finally {
    toolbarLayoutLoaded.value = true;
  }
}

function persist(next: ToolbarState): Promise<boolean> {
  try {
    return invoke(SeelenCommand.StateWriteToolbarItems, { items: next })
      .then(() => true)
      .catch((error) => {
        message.error(String(error));
        return false;
      });
  } catch (error) {
    message.error(String(error));
    return Promise.resolve(false);
  }
}

export function patchToolbarLayout(updater: (current: ToolbarState) => ToolbarState): Promise<boolean> {
  const previous = toolbarLayout.value;
  const next = updater(previous);
  if (next === previous) return Promise.resolve(true);
  toolbarLayout.value = next;
  const write = writeTail.then(async () => {
    const ok = await persist(next);
    if (!ok && toolbarLayout.value === next) toolbarLayout.value = previous;
    return ok;
  });
  writeTail = write.then(() => undefined, () => undefined);
  return write;
}

export function setStatusBarEntry(id: string, enabled: boolean) {
  return patchToolbarLayout((current) => {
    const strip = (items: ToolbarItem2[]) => items.filter((item) => toolbarItemId(item) !== id);
    const left = strip(current.left);
    const center = strip(current.center);
    const right = strip(current.right);
    if (enabled) right.push(id as PluginId);
    return { ...current, left, center, right };
  });
}

export function moveStatusBarEntry(id: string, delta: number) {
  return patchToolbarLayout((current) => {
    const index = current.right.findIndex((item) => toolbarItemId(item) === id);
    if (index < 0) return current;
    const target = Math.max(0, Math.min(current.right.length - 1, index + delta));
    if (target === index) return current;
    const right = [...current.right];
    const [entry] = right.splice(index, 1);
    right.splice(target, 0, entry!);
    return { ...current, right };
  });
}

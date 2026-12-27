import { selectForegroundWindows } from "libs/ui/svelte/utils/foregroundWindows.ts";
import { Widget } from "@seelen-ui/lib";
import { FancyToolbarSide, type UserAppWindowColors } from "@seelen-ui/lib/types";
import { settingsState } from "./settings.svelte.ts";
import { focused, interactables, windowsColors } from "./getters.svelte.ts";

export { focused, interactables, windowsColors };

const widget = Widget.getCurrent();

const foregroundWindows = $derived(selectForegroundWindows(interactables.value, widget.decoded.monitorId));

const _isTbOverlapped = $derived.by(() => {
  // A non-interactable foreground (start menu, desktop, etc.) ignores the overlap if the user wants it.
  const foreground = focused.value;
  if (settingsState.showOnShellFocus && !interactables.value.some((w) => w.id === foreground.id)) {
    return false;
  }

  // Check if any interactable window overlaps with the hitbox
  const a = settingsState.widgetRect;
  for (const app of interactables.value) {
    if (app.monitor !== widget.decoded.monitorId || app.isIconic || !app.rect) continue;
    const b = app.rect;

    if (!(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)) {
      return true;
    }
  }

  return false;
});

const _currentMonitorMaximizedColors = $derived.by((): UserAppWindowColors | null => {
  const { maximized } = foregroundWindows;
  if (!maximized) return null;
  return windowsColors.value[maximized.id] ?? null;
});

class WindowsState {
  get topInteractableWindow() {
    return foregroundWindows.top;
  }

  get thereIsMaximizedOnBg() {
    return !!foregroundWindows.maximized;
  }

  get isTbOverlapped() {
    return _isTbOverlapped;
  }
}

export const windowsState = new WindowsState();

$effect.root(() => {
  $effect(() => {
    const colors = _currentMonitorMaximizedColors;
    const root = document.documentElement;

    root.dataset.thereIsMaximizedOnBg = `${!!colors}`;

    if (!colors) {
      root.style.removeProperty("--window-gradient");
      return;
    }

    const toRgba = ({ r, g, b, a }: { r: number; g: number; b: number; a: number }) =>
      `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`;

    const toGradient = (stops: typeof colors.top) =>
      `linear-gradient(to right,${
        stops
          .map((c, i) => `${toRgba(c)} ${((i / (stops.length - 1)) * 100).toFixed(1)}%`)
          .join(",")
      })`;

    if (settingsState.position === FancyToolbarSide.Top) {
      root.style.setProperty("--window-gradient", toGradient(colors.top));
    } else {
      root.style.setProperty("--window-gradient", toGradient(colors.bottom));
    }
  });
});

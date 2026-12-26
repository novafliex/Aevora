import { HideMode, WegAttentionReveal, WindowAttention } from "@seelen-ui/lib/types";
import { mousePos, focused, interactables, virtualDesktops, widgetStatuses } from "./getters.svelte.ts";
import { settingsState } from "./settings.svelte.ts";
import { systemState } from "./system.svelte.ts";
import { windowsState } from "./windows.svelte.ts";
import { isThisWebviewFocused, isTouchPrimary } from "libs/ui/svelte/utils";

const isSwitchingWorkspace = $derived(virtualDesktops.value.switching);

/** a window shown on this dock asks for attention and the user wants to see it */
const isRevealedByAttention = $derived.by(() => {
  const reveal = settingsState.value.revealOnAttention;
  if (reveal === WegAttentionReveal.Never) return false;

  return windowsState.dockWindows.some((w) =>
    reveal === WegAttentionReveal.WhileFlashing
      ? w.attention === WindowAttention.Flashing
      : w.attention === WindowAttention.Highlighted
  );
});

// A transparent WebView can miss pointerleave when Windows switches the hit-test target.
const pointerInBand = $derived.by(() => {
  const {x,y}=mousePos.value;
  const r=settingsState.widgetRect.hitboxRect;
  return x>=r.left && x<r.right && y>=r.top && y<r.bottom;
});

let _hiddenByAutohide = $state(false);
let _isDraggingItem = $state(false);

export const dockShouldBeHidden = {
  get value() {
    return _hiddenByAutohide;
  },
  get pointerInBand(){
    return pointerInBand;
  },
};

export function setDockIsDraggingItem(isDragging: boolean): void {
  _isDraggingItem = isDragging;
}

export const dockIsDragging = {
  get value() {
    return _isDraggingItem;
  },
};

// Derive a scalar so frequent window/title updates cannot postpone the same deadline.
const transition = $derived.by(() => {
    if (isSwitchingWorkspace) return "pause";
    const { hideMode, position } = settingsState;
    const isMouseOverEdge = systemState.mouseAtEdge === position;
    const activeWindow = interactables.value.find(w => w.id === focused.value?.id);
    const fullscreen = activeWindow?.monitor === systemState.currentMonitor.id && activeWindow.isFullscreen;
    const mediaPopupFocused = widgetStatuses.value.some(w =>
      w.widgetId === "@seelen/media-popup" && w.webviewWindowId === focused.value?.id,
    );

    let hidden = false;
    let flush = false;

    switch (hideMode) {
      case HideMode.Never:
        hidden = false;
        flush = true;
        break;
      case HideMode.Always:
        hidden = !isTouchPrimary.value && !isThisWebviewFocused.value && !isMouseOverEdge;
        flush = isTouchPrimary.value;
        break;
      case HideMode.OnOverlap:
        hidden = !isTouchPrimary.value &&
          windowsState.isDockOverlapped &&
          !isThisWebviewFocused.value &&
          !isMouseOverEdge;
        flush = isTouchPrimary.value;
        break;
    }

    if (_isDraggingItem || mediaPopupFocused) {
      hidden = false;
      flush = true;
    }

    if (hidden && isRevealedByAttention) {
      hidden = false;
    }

    if (fullscreen && hideMode !== HideMode.Never && !_isDraggingItem && !mediaPopupFocused) {
      hidden = true;
    }

    return flush ? "show-now" : hidden ? "hide" : "show";
});

$effect.root(() => {
  $effect(() => {
    const action = transition;
    if (action === "pause") return;
    if (action === "show-now") {
      _hiddenByAutohide = false;
      return;
    }
    const hide = action === "hide";
    const delay = hide ? settingsState.delayToHide : settingsState.delayToShow;
    const timeout = setTimeout(() => { _hiddenByAutohide = hide; }, delay);
    return () => clearTimeout(timeout);
  });
});

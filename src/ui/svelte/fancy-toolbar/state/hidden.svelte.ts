import { SeelenEvent, subscribe } from "@seelen-ui/lib";
import { HideMode } from "@seelen-ui/lib/types";
import { isThisWebviewFocused, isTouchPrimary } from "libs/ui/svelte/utils/signals.svelte.ts";
import { monitors, mousePos, virtualDesktops } from "./getters.svelte.ts";
import { policy } from "./policy.svelte";
import { settingsState } from "./settings.svelte.ts";
import { systemState } from "./system.svelte.ts";
import { windowsState } from "./windows.svelte.ts";

// Only listen to global mouse moves while edge-reveal or auto-hide actually needs them.
// The default "always visible" toolbar has no subscription, so the host cursor tracker
// can stay asleep instead of broadcasting every pointer move at 10 Hz.
$effect.root(() => {
  let unsubscribe: (() => void) | undefined;
  let generation = 0;

  $effect(() => {
    const needMouse =
      policy.value === "edge" || settingsState.hideMode === HideMode.Always;
    const token = ++generation;

    const detach = () => {
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = undefined;
      }
    };

    if (!needMouse) {
      detach();
      return;
    }

    let canceled = false;
    void subscribe(SeelenEvent.GlobalMouseMove, (e) => {
      const [x, y] = e.payload;
      const edge = 4 * (monitors.value[0]?.scaleFactor ?? 1);
      if (
        policy.value === "edge" ||
        monitors.value.some(m =>
          x >= m.rect.left && x <= m.rect.right &&
          (y <= m.rect.top + edge || y >= m.rect.bottom - 1 - edge)
        )
      ) {
        mousePos.setByPayload(e);
      }
    }).then((fn) => {
      if (canceled || token !== generation) {
        fn();
      } else {
        unsubscribe = fn;
      }
    });

    return () => {
      canceled = true;
      if (token === generation) {
        generation++;
      }
      detach();
    };
  });
});

const isSwitchingWorkspace = $derived(virtualDesktops.value.switching);

let hovering = $state(false);
document.addEventListener("mouseenter", () => hovering = true);
document.addEventListener("mouseleave", () => hovering = false);
let _hiddenByAutohide = $state(false);
let _isDraggingItem = $state(false);

export const hiddenByAutohide = {
  get value() {
    return _hiddenByAutohide;
  },
};

export function setToolbarIsDraggingItem(isDragging: boolean): void {
  _isDraggingItem = isDragging;
}

$effect.root(() => {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  $effect(() => {
    if (isSwitchingWorkspace) {
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
      return;
    }

    const { delayToHide, delayToShow, hideMode, position } = settingsState;
    const isMouseOverEdge = hideMode === HideMode.Always && systemState.mouseAtEdge === position;

    let hidden = false;
    let flush = false;

    switch (hideMode) {
      case HideMode.Never:
        hidden = false;
        flush = true;
        break;
      case HideMode.Always:
        hidden = !hovering && !isMouseOverEdge;
        flush = false;
        break;
      case HideMode.OnOverlap:
        hidden = !isTouchPrimary.value &&
          windowsState.isTbOverlapped &&
          !isThisWebviewFocused.value &&
          !isMouseOverEdge;
        flush = false;
        break;
    }

    if (_isDraggingItem) {
      hidden = false;
      flush = true;
    }

    if (hidden) {
      timeout = setTimeout(() => {
        _hiddenByAutohide = true;
      }, Math.max(300,delayToHide));
    } else {
      if (flush) {
        _hiddenByAutohide = false;
      } else {
        timeout = setTimeout(() => {
          _hiddenByAutohide = false;
        }, delayToShow);
      }
    }

    return () => {
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
    };
  });
});

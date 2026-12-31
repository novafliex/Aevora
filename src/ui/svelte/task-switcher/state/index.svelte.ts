import { invoke, SeelenCommand } from "@seelen-ui/lib";
import z from "zod";
import { focusedWinId, previews, settings, virtualDesktops, widget, windows } from "./getters.svelte.ts";
import { monitors } from "libs/ui/svelte/runes/monitors.svelte.ts";
import { filterSwitcherWindows } from "./filterWindows.ts";

export { focusedWinId, previews, settings, widget, windows };

const WidgetConfigSchema = z.object({
  onlyOnActiveMonitor: z.boolean(),
  // optional so configs saved before this setting existed still parse
  onlyOnActiveWorkspace: z.boolean().optional(),
});

const widgetConfig = $derived.by(
  () =>
    WidgetConfigSchema.safeParse(settings.value.getCurrentWidgetConfig()).data ??
      (widget.getDefaultConfig() as unknown as z.infer<typeof WidgetConfigSchema>),
);

// +++++++++++++++++++++++ Reactive State +++++++++++++++++++++++

let showing = $state(false);
let presented = $state(false);
let focusRequested = $state(false);
let autoConfirm = $state(false);

let desiredPosition = $state<{ x: number; y: number } | null>(null);

let selectedWindow = $state<string | null>(focusedWinId.value ?? null);

// Sync selectedWindow with focused window when the switcher is not visible
$effect.root(() => {
  $effect(() => {
    if (!showing) {
      const win = filteredWindows.find((w) => w.id === focusedWinId.value);
      selectedWindow = win?.id ?? null;
    }
  });
});

// Monitor under the cursor position that triggered the switcher, falling back to primary
let activeMonitor = $derived.by(() => {
  const pos = desiredPosition;
  const found = pos &&
    monitors.all.find(
      (m) =>
        m.rect.left <= pos.x &&
        pos.x < m.rect.right &&
        m.rect.top <= pos.y &&
        pos.y < m.rect.bottom,
    );
  return found || monitors.primaryMonitor;
});

// Windows shown in the switcher, optionally restricted to the active monitor and/or workspace
let filteredWindows = $derived(
  filterSwitcherWindows(windows.value, {
    onlyOnActiveMonitor: widgetConfig.onlyOnActiveMonitor,
    onlyOnActiveWorkspace: widgetConfig.onlyOnActiveWorkspace,
    activeMonitorId: activeMonitor?.id ?? null,
    virtualDesktops: virtualDesktops.value,
  }),
);

$effect.root(() => {
  widget.attachPosition();
  $effect(() => {
    widget.setPosition(monitors.desktopRect);
  });
});

// +++++++++++++++++++++++ State Class +++++++++++++++++++++++

class State {
  get presented() {
    return presented;
  }

  get showing() {
    return showing;
  }

  set showing(value: boolean) {
    showing = value;
  }

  get windows() {
    return filteredWindows;
  }

  get previews() {
    return previews.value;
  }

  get selectedWindow() {
    return selectedWindow;
  }

  set selectedWindow(value: string | null) {
    selectedWindow = value;
  }

  get activeMonitor() {
    return activeMonitor;
  }
}

export const globalState = new State();

// +++++++++++++++++++++++ Visibility +++++++++++++++++++++++

$effect.root(() => {
  $effect(() => {
    let cancelled = false;

    if (!showing) {
      focusRequested = false;
      presented = false;
      void widget.hide();
      return;
    }

    // A cold WebView may finish mounting after Alt was released. Confirm
    // the selected task without showing or focusing a stale overlay.
    const automatic = autoConfirm;
    async function present() {
      if (automatic) {
        const held = await invoke(SeelenCommand.GetKeyState, { key: "Alt" });
        if (cancelled) return;
        if (!held) {
          onAltKeyUp();
          return;
        }
      }
      // Never mount task buttons (and their focus effects) for quick taps.
      presented = true;
      await widget.show();
      if (cancelled) return;
      await widget.focus();
      if (cancelled) return;
      focusRequested = true;
      if (!automatic) return;
      while (!cancelled) {
        const held = await invoke(SeelenCommand.GetKeyState, { key: "Alt" });
        if (cancelled) return;
        if (!held) {
          onAltKeyUp();
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }
    void present().catch(error => {
      if (cancelled) return;
      console.error("Could not present task switcher", error);
      showing = false;
    });

    return () => {
      cancelled = true;
    };
  });

  // Allow the native show/focus calls to finish before starting the blur timeout.
  $effect(() => {
    if (!focusRequested || focusedWinId.value === widget.windowId) return;
    const timer = setTimeout(() => {
      if (focusedWinId.value !== widget.windowId) showing = false;
    }, 100);
    return () => clearTimeout(timer);
  });
});

// +++++++++++++++++++++++ Triggering +++++++++++++++++++++++

function onAltKeyUp() {
  if (showing && autoConfirm) {
    showing = false;
    if (!selectedWindow) return;
    invoke(SeelenCommand.WegToggleWindowState, {
      id: selectedWindow,
      wasFocused: false,
    });
  }
}

widget.onTrigger((payload) => {
  const direction: string = (payload.customArgs?.direction as string) || "next";
  const autoConfirmValue: boolean = (payload.customArgs?.autoConfirm as boolean) || false;

  // Only capture autoConfirm and the trigger monitor on the first trigger (when switcher was hidden),
  // and do it before filtering windows so the monitor filter reflects the new cursor position.
  if (!showing) {
    autoConfirm = autoConfirmValue;
    if (payload.desiredPosition) {
      desiredPosition = payload.desiredPosition;
    }
  }

  const targetWindows = filteredWindows;
  if (targetWindows.length === 0) {
    showing = false;
    return;
  }

  // Use the currently selected window when already showing, otherwise start from focused
  const currentHwnd = showing ? selectedWindow : focusedWinId.value;

  let index = targetWindows.findIndex((w) => w.id === currentHwnd);
  if (direction === "next") {
    if (index === -1) index = targetWindows.length - 1;
    selectedWindow = targetWindows[(index + 1) % targetWindows.length]?.id ?? null;
  } else if (direction === "previous") {
    if (index === -1) index = 0;
    selectedWindow = targetWindows[(index - 1 + targetWindows.length) % targetWindows.length]?.id ?? null;
  }

  showing = true;
});

window.onkeydown = (e) => {
  if (e.key === "Escape") {
    showing = false;
  }
};

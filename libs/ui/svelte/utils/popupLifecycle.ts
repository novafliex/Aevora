import type { Widget } from "@seelen-ui/lib";
import { emit } from "@tauri-apps/api/event";

export const POPUP_VISIBILITY_EVENT = "aevora://popup-visibility";

export interface PopupVisibilityPayload {
  id: string;
  open: boolean;
}

export interface PopupLifecycleOptions {
  /** Called after the popup becomes hidden (reset secondary views, clear transient state). */
  onClose?: () => void;
}

/**
 * Shared lifecycle for top-bar popovers: Esc dismisses immediately, visibility is
 * broadcast to the toolbar so its entry can show an active state, and the listener
 * is removed when the widget is destroyed.
 */
export function bindPopupLifecycle(widget: Widget, options: PopupLifecycleOptions = {}) {
  const publish = (open: boolean) => {
    void emit<PopupVisibilityPayload>(POPUP_VISIBILITY_EVENT, { id: widget.id, open }).catch(() => {});
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    widget.hide().catch(console.error);
  };

  window.addEventListener("keydown", onKeyDown);
  const unsubscribe = widget.onVisibilityChange((visible) => {
    if (!visible) {
      options.onClose?.();
    }
    publish(visible);
  });

  publish(widget.visible);

  return () => {
    window.removeEventListener("keydown", onKeyDown);
    unsubscribe();
    publish(false);
  };
}

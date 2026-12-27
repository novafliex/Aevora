import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { FancyToolbarSide } from "@seelen-ui/lib/types";
import { currentMonitorId, monitors } from "./getters.svelte.ts";
import { policy } from "./policy.svelte";

// A monitor can disappear before its toolbar webview is destroyed.
let lastMonitor: (typeof monitors.value)[number] | undefined;

const _currentMonitor = $derived.by(() => {
  const monitor = monitors.value.find((m) => m.id === currentMonitorId);
  if (monitor) lastMonitor = monitor;
  const current = lastMonitor ?? monitors.value.find((m) => m.isPrimary) ?? monitors.value[0];
  if (!current) throw new Error("No monitor geometry available");
  return current;
});

let cursor = $state.raw<[number, number] | null>(null);

$effect.root(() => {
  $effect(() => {
    if (policy.value !== "edge") return;

    let active = true;
    let moved = false;
    let unsubscribe: (() => void) | undefined;

    async function trackCursor() {
      const stop = await subscribe(SeelenEvent.GlobalMouseMove, ({ payload }) => {
        if (!active) return;
        moved = true;
        cursor = payload;
      });
      if (!active) return stop();
      unsubscribe = stop;

      // A stationary pointer produces no move event. Never overwrite a more recent move.
      if (moved) return;
      const position = await invoke(SeelenCommand.GetMousePosition);
      if (active && !moved) cursor = position;
    }

    void trackCursor().catch(console.error);
    return () => {
      active = false;
      unsubscribe?.();
      cursor = null;
    };
  });
});

const THRESHOLD = 2;
function inRange(value: number, origin: number) {
  return value >= origin - THRESHOLD && value <= origin + THRESHOLD;
}

const _mouseAtEdge = $derived.by((): FancyToolbarSide | null => {
  if (!cursor) return null;
  const box = _currentMonitor.rect;
  const [x, y] = cursor;

  const isOutHorizontally = x < box.left || x > box.right;
  if (!isOutHorizontally) {
    if (inRange(y, box.top)) return FancyToolbarSide.Top;
    if (inRange(y, box.bottom - 1)) return FancyToolbarSide.Bottom;
  }

  return null;
});

class SystemState {
  get currentMonitor() {
    return _currentMonitor;
  }

  get mouseAtEdge(): FancyToolbarSide | null {
    return _mouseAtEdge;
  }
}

export const systemState = new SystemState();

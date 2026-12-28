import type { ScopedFeed } from "./scopedFeed.ts";

interface VisibilitySource {
  readonly visible: boolean;
  onVisibilityChange(callback: (visible: boolean) => void): () => void;
}
interface DelayDriver<H> {
  set(callback: () => void, delay: number): H;
  clear(handle: H): void;
}

/** Keep a large snapshot stream only while its owning surface is visible.
 * Retain through the brief hide animation; a quick reopen cancels release. */
export function followVisibleFeed<T, H>(
  source: VisibilitySource,
  feed: Pick<ScopedFeed<T>, "retain">,
  delay: number,
  timer: DelayDriver<H>,
): () => void {
  let release: (() => void) | null = null;
  let timerHandle: H | null = null;
  let disposed = false;
  function cancelRelease() {
    if (timerHandle !== null) timer.clear(timerHandle);
    timerHandle = null;
  }
  function onVisible(visible: boolean) {
    if (disposed) return;
    cancelRelease();
    if (visible) {
      release ??= feed.retain();
    } else if (release) {
      timerHandle = timer.set(() => {
        timerHandle = null;
        if (!disposed && !source.visible) {
          release?.();
          release = null;
        }
      }, delay);
    }
  }
  const unsubscribe = source.onVisibilityChange(onVisible);
  onVisible(source.visible);
  return () => {
    if (disposed) return;
    disposed = true;
    cancelRelease();
    unsubscribe();
    release?.();
    release = null;
  };
}

export function followWidgetFeed<T>(source: VisibilitySource, feed: Pick<ScopedFeed<T>, "retain">): () => void {
  const cleanup = followVisibleFeed(source, feed, 250, {
    set: (callback, delay) => setTimeout(callback, delay),
    clear: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
  });
  window.addEventListener("pagehide", cleanup, { once: true });
  return cleanup;
}

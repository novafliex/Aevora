import { getAbortSignal, untrack } from "svelte";
import type { ToolbarItem } from "@seelen-ui/lib/types";

const MIN_RETRY_DELAY_MS = 30_000;
const MAX_TIMER_DELAY_MS = 2_147_483_647;

function scheduleBatch(periodMs: number, batch: Array<() => void>) {
  // Plugin periods are u32 seconds, but browser timer delays are signed i32 milliseconds.
  const ticksPerRefresh = Math.ceil(periodMs / MAX_TIMER_DELAY_MS);
  let ticks = 0;
  return setInterval(() => {
    if (++ticks < ticksPerRefresh) return;
    ticks = 0;
    for (const refresh of batch) refresh();
  }, Math.ceil(periodMs / ticksPerRefresh));
}

export function createRemoteDataResolver(
  getRemoteData: () => ToolbarItem["remoteData"],
): Record<string, unknown> {
  const fetchedData = $state<Record<string, unknown>>({});

  $effect(() => {
    const entries = Object.entries(getRemoteData());
    if (!entries.length) return;

    const lifetime = getAbortSignal();
    const batches = new Map<number, Array<() => void>>();
    const pending = new Map<string, { controller: AbortController; retryAt: number }>();
    lifetime.addEventListener("abort", () => {
      for (const { controller } of pending.values()) controller.abort();
    }, { once: true });

    async function fetchKey(key: string, rd: ToolbarItem["remoteData"][string], periodMs: number) {
      if (lifetime.aborted) return;

      // Skip overlapping polls, including while reading the body. Use the existing
      // timer to replace stalled requests after at least two periods and 30 seconds.
      const now = performance.now();
      const previous = pending.get(key);
      if (previous && now < previous.retryAt) return;
      previous?.controller.abort();

      const controller = new AbortController();
      const { signal } = controller;
      const retryAt = now + Math.max(MIN_RETRY_DELAY_MS, 2 * periodMs);
      pending.set(key, { controller, retryAt });
      try {
        const init = rd.requestInit;
        if (init != null && typeof init !== "object") throw new TypeError("Invalid requestInit");
        const response = await fetch(rd.url, { ...init, signal });
        if (signal.aborted) return;
        const data = response.headers.get("Content-Type")?.includes("application/json")
          ? await response.json()
          : await response.text();
        if (!signal.aborted) {
          // `set()` rejects `$state` writes made while the active reaction is a
          // derived/block/eager reaction (see `set()` in Svelte's `sources.js`),
          // and the toolbar flushes those constantly. A fetch completion is a
          // microtask that can land inside such a context — the write then
          // throws `state_unsafe_mutation` and the payload never reaches the
          // script scope. This write reads no reactive state, so run it
          // untracked to escape that context.
          untrack(() => {
            fetchedData[key] = data;
          });
        }
      } catch (err) {
        if (!signal.aborted) console.error(`Error fetching ${key}:`, err);
      } finally {
        // A canceled request can settle after its replacement has started.
        if (pending.get(key)?.controller === controller) pending.delete(key);
      }
    }

    // Keep each key's initial request and refresh period, sharing timers within this item.
    for (const [key, rd] of entries) {
      if (!rd) continue;
      const periodMs = (rd.updateIntervalSeconds ?? 0) * 1000;
      const refresh = () => void fetchKey(key, rd, periodMs);
      refresh();
      if (!Number.isSafeInteger(periodMs) || periodMs <= 0) continue;
      const batch = batches.get(periodMs);
      if (batch) batch.push(refresh);
      else batches.set(periodMs, [refresh]);
    }

    const timers = Array.from(batches, ([periodMs, batch]) => scheduleBatch(periodMs, batch));
    return () => timers.forEach(clearInterval);
  });

  return fetchedData;
}

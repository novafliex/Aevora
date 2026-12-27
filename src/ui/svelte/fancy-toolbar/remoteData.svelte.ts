import { getAbortSignal, untrack } from "svelte";
import type { ToolbarItem } from "@seelen-ui/lib/types";

export function createRemoteDataResolver(
  getRemoteData: () => ToolbarItem["remoteData"],
): Record<string, unknown> {
  const fetchedData = $state<Record<string, unknown>>({});

  $effect(() => {
    const entries = Object.entries(getRemoteData());
    if (!entries.length) return;

    const signal = getAbortSignal();
    const batches = new Map<number, Array<() => void>>();

    async function fetchKey(key: string, rd: ToolbarItem["remoteData"][string]) {
      if (signal.aborted) return;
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
      }
    }

    // Keep each key's initial request and refresh period, sharing timers within this item.
    for (const [key, rd] of entries) {
      if (!rd) continue;
      const refresh = () => void fetchKey(key, rd);
      refresh();
      const seconds = rd.updateIntervalSeconds;
      if (!seconds) continue;
      const batch = batches.get(seconds);
      if (batch) batch.push(refresh);
      else batches.set(seconds, [refresh]);
    }

    const timers = Array.from(batches, ([seconds, batch]) =>
      setInterval(() => {
        for (const refresh of batch) refresh();
      }, seconds * 1000)
    );
    return () => timers.forEach(clearInterval);
  });

  return fetchedData;
}

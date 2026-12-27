import { untrack } from "svelte";
import type { ToolbarItem } from "@seelen-ui/lib/types";
import { isSafeRemoteDataKey, startRemotePolling } from "./remotePolling.ts";

export function createRemoteDataResolver(
  getRemoteData: () => ToolbarItem["remoteData"],
): Record<string, any> {
  let fetchedData = $state<Record<string, any>>({});

  $effect(() => {
    const config = getRemoteData();
    // Never keep values from a removed or changed URL in the script's scope.
    untrack(() => {
      for (const key of Object.keys(fetchedData)) delete fetchedData[key];
    });
    const releases: Array<() => void> = [];
    for (const [key, rd] of Object.entries(config)) {
      if (!rd || !isSafeRemoteDataKey(key)) continue;
      releases.push(startRemotePolling({
        intervalSeconds: rd.updateIntervalSeconds,
        timer: { schedule: (callback, delay) => setTimeout(callback, delay), clear: (handle) => clearTimeout(handle) },
        fetch: async (signal) => {
          const response = await fetch(rd.url, { ...(rd.requestInit as RequestInit), signal });
          return response.headers.get("Content-Type")?.includes("application/json")
            ? await response.json()
            : await response.text();
        },
        onValue: (data) => untrack(() => { fetchedData[key] = data; }),
        onError: (error) => console.error(`Error fetching ${key}:`, error),
      }));
    }
    return () => releases.forEach((release) => release());
  });

  return fetchedData;
}

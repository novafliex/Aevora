import type { WlanBssEntry } from "@seelen-ui/lib/types";

/** Selection identity is disjoint from every real SSID, including the old sentinel. */
export function networkSelectionKey(ssid: string | null | undefined): string {
  return ssid ? `ssid:${ssid}` : "hidden:";
}

export function groupNetworks<T extends Pick<WlanBssEntry, "ssid" | "signal" | "known" | "connected">>(entries: readonly T[]) {
  const hidden: T[] = [];
  const groups = new Map<string, [T, ...T[]]>();
  for (const entry of entries) {
    if (!entry.ssid) { hidden.push(entry); continue; }
    const group = groups.get(entry.ssid);
    if (group) group.push(entry);
    else groups.set(entry.ssid, [entry]);
  }
  hidden.sort((a, b) => b.signal - a.signal);
  // Sort groups by strongest signal; choose the actual connected BSSID (or a
  // saved profile) as the group representative before rendering actions.
  const sorted = [...groups.values()].map((group) => {
    group.sort((a, b) => b.signal - a.signal);
    const maxSignal = group[0]!.signal;
    group.sort((a, b) => Number(b.connected) - Number(a.connected) || Number(b.known) - Number(a.known));
    return { group, maxSignal };
  }).sort((a, b) => b.maxSignal - a.maxSignal).map(({ group }) => group);
  const connected = sorted.find((group) => group[0]!.connected);
  const known = sorted.filter((group) => !group[0]!.connected && group[0]!.known);
  const unknown = sorted.filter((group) => !group[0]!.connected && !group[0]!.known);
  return { connected, known, unknown, hidden };
}

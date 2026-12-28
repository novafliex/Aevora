import assert from "node:assert/strict";
import test from "node:test";
import { groupNetworks, networkSelectionKey } from "./networkGroups.ts";

const entry = (ssid: string | null, signal: number, connected = false, known = false) => ({ ssid, signal, connected, known });

test("nearby SSIDs that overlap object properties are ordinary networks", () => {
  const entries = ["__proto__", "constructor", "toString", "__HIDDEN_SSID__"].map((ssid, i) => entry(ssid, i));
  const { unknown, hidden } = groupNetworks([...entries, entry(null, 20)]);
  assert.equal(unknown.length, 4);
  assert.deepEqual(unknown.flat().map((e) => e.ssid).sort(), entries.map((e) => e.ssid).sort());
  assert.equal(hidden.length, 1);
  assert.notEqual(networkSelectionKey("__HIDDEN_SSID__"), networkSelectionKey(null));
  assert.notEqual(networkSelectionKey("hidden:"), networkSelectionKey(null));
});

test("actions use connected or known access point even if another is stronger", () => {
  const connected = entry("Campus", 20, true, true);
  const known = entry("Home", 30, false, true);
  const result = groupNetworks([entry("Campus", 99), connected, entry("Home", 90), known, entry("Other", 70)]);
  assert.equal(result.connected?.[0], connected);
  assert.equal(result.known[0]?.[0], known);
  assert.equal(result.unknown[0]?.[0]?.ssid, "Other");
});

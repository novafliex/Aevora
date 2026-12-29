import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultQuickSettingsConfig,
  normalizeQuickSettingsConfig,
  resetQuickSettingsConfig,
} from "./configModel.ts";

test("legacy v1 layout migrates to v2 items, preserving visibility and extension fields", () => {
  const config = normalizeQuickSettingsConfig({
    version: 1,
    order: ["audio", "audio", "unknown"],
    enabled: { audio: false, brightness: false, links: false, future: true },
    custom: { x: 1 },
  });
  assert.equal(config.version, 2);
  assert.deepEqual(
    config.items.map((item) => item.id),
    ["volume", "wifi", "bluetooth", "darkMode", "brightness", "battery", "dnd", "airplane", "hotspot", "hdr"],
  );
  assert.equal(config.items.find((item) => item.id === "volume")?.enabled, false);
  assert.equal(config.items.find((item) => item.id === "brightness")?.enabled, false);
  assert.equal(config.items.find((item) => item.id === "dnd")?.enabled, false);
  assert.equal(config.items.find((item) => item.id === "airplane")?.enabled, false);
  assert.equal((config.enabled as unknown), undefined);
  assert.deepEqual(config.custom, { x: 1 });
  assert.deepEqual(resetQuickSettingsConfig(config).custom, { x: 1 });
  assert.deepEqual(resetQuickSettingsConfig(config).items, defaultQuickSettingsConfig().items);
});

test("v2 items normalize duplicates and append missing optional items disabled by default", () => {
  const config = normalizeQuickSettingsConfig({
    version: 2,
    items: [
      { id: "volume", enabled: false },
      { id: "volume", enabled: true },
      { id: "unknown", enabled: true },
      { id: "wifi" },
    ],
  });
  assert.deepEqual(config.items.slice(0, 2), [
    { id: "volume", enabled: false },
    { id: "wifi", enabled: true },
  ]);
  assert.equal(config.items.filter((item) => item.id === "volume").length, 1);
  assert.equal(config.items.find((item) => item.id === "airplane")?.enabled, false);
});

test("corrupt or future-version storage is rejected rather than replaced", () => {
  assert.throws(() => normalizeQuickSettingsConfig(null));
  assert.throws(() => normalizeQuickSettingsConfig([]));
  assert.throws(() => normalizeQuickSettingsConfig({ version: 2 }));
  assert.throws(() => normalizeQuickSettingsConfig({ version: 3, items: [] }));
});

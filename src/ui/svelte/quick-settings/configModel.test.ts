import assert from "node:assert/strict";
import test from "node:test";
import { normalizeQuickSettingsConfig, resetQuickSettingsConfig } from "./configModel.ts";

test("legacy layout normalizes duplicates and preserves unrelated extension fields", () => {
  const config = normalizeQuickSettingsConfig({ order: ["audio","audio","unknown"], enabled: {audio:false,future:true}, custom:{x:1} });
  assert.deepEqual(config.order, ["audio","toggles","brightness","battery","links"]);
  assert.equal(config.enabled.audio, false);
  assert.equal((config.enabled as Record<string,boolean>).future,true);
  assert.deepEqual(config.custom,{x:1});
  assert.deepEqual(resetQuickSettingsConfig(config).custom,{x:1});
});

test("corrupt or future-version storage is rejected rather than replaced", () => {
  assert.throws(() => normalizeQuickSettingsConfig(null));
  assert.throws(() => normalizeQuickSettingsConfig([]));
  assert.throws(() => normalizeQuickSettingsConfig({version:2}));
});

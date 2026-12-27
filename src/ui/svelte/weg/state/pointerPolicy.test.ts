import assert from "node:assert/strict";
import test from "node:test";
import { HideMode } from "@seelen-ui/lib/types";
import { needsDockGlobalPointer } from "./pointerPolicy.ts";

test("always-visible Dock does not need global pointer tracking, but edge-reveal modes do", () => {
  assert.equal(needsDockGlobalPointer(HideMode.Never), false);
  assert.equal(needsDockGlobalPointer(HideMode.Always), true);
  assert.equal(needsDockGlobalPointer(HideMode.OnOverlap), true);
});

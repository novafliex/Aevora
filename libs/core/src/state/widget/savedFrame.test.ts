import assert from "node:assert/strict";
import test from "node:test";
import { savedWidgetFrame } from "./savedFrame.ts";

const current = { x: 10, y: 20, width: 400, height: 200 };

test("valid saved negative and zero coordinates restore at prior size", () => {
  assert.deepEqual(savedWidgetFrame(["-1200", "0", "250", "100"], current, false), { x: -1200, y: 0, width: 250, height: 100 });
});

test("missing or corrupted dimensions use the live native frame; autosize ignores saved dimensions", () => {
  assert.deepEqual(savedWidgetFrame(["0", "20", null, "NaN"], current, false), { ...current, x: 0 });
  assert.deepEqual(savedWidgetFrame(["0", "20", "50", "1"], current, true), { ...current, x: 0 });
});

test("malformed, non-finite, overflowed or empty frames are not restored", () => {
  for (const x of [null, "", " ", "NaN", "Infinity", "1.5", "2147483648"]) {
    assert.equal(savedWidgetFrame([x, "0", "100", "100"], current, false), null);
  }
  assert.equal(savedWidgetFrame(["2147483640", "0", "100", "100"], current, false), null);
  assert.equal(savedWidgetFrame(["0", "0", null, "0"], { ...current, height: 0 }, false), null);
});

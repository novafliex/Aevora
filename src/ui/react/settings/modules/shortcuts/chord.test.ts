import test from "node:test";
import assert from "node:assert/strict";
import { bindingId, chord, protectedChord, withBinding } from "./chord.ts";

test("modifier order and aliases cannot hide conflicts", () => {
  assert.equal(chord(["Control", "Alt", "K"]), chord(["alt", "Ctrl", "k"]));
  assert.notEqual(chord(["Shift", "K"]), chord(["Ctrl", "K"]));
});

test("common system combinations stay protected", () => {
  assert.ok(protectedChord(["Meta", "L"]));
  assert.ok(protectedChord(["D", "Ctrl", "Win"]));
  assert.ok(protectedChord(["Alt", "Tab"]));
  assert.equal(protectedChord(["Ctrl", "Shift", "K"]), false);
  assert.equal(protectedChord([]), false);
});

test("clear and reset remain distinct after serialization and leave siblings untouched", () => {
  const original = { first: ["Alt", "1"], second: ["Alt", "2"] };
  const cleared = withBinding(original, "first", []);
  const reloaded = JSON.parse(JSON.stringify(cleared));
  assert.deepEqual(reloaded.first, []);
  const reset = withBinding<string[]>(reloaded, "first", undefined);
  assert.equal(Object.hasOwn(reset, "first"), false);
  assert.deepEqual(reset.second, original.second);
  assert.deepEqual(original.first, ["Alt", "1"]);
});

test("same action name in different widgets has independent conflict markers", () => {
  assert.notEqual(bindingId({ widgetId: "clock", id: "toggle" }), bindingId({ widgetId: "dock", id: "toggle" }));
  assert.notEqual(bindingId({ widgetId: null, id: "toggle" }), bindingId({ widgetId: "dock", id: "toggle" }));
});

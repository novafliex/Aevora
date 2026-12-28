import assert from "node:assert/strict";
import test from "node:test";
import { applyLocalEdits } from "./settingsEdit.ts";

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("monitor defaults that were not edited do not become writes", () => {
  const saved = { monitors: {}, language: "en" };
  const baseline = { monitors: { new: { width: 40 } }, language: "en" };
  const draft = { ...baseline, language: "zh" };
  assert.deepEqual(plain(applyLocalEdits(baseline, draft, saved)), { monitors: {}, language: "zh" });
});

test("editing a synthesized monitor creates the intended monitor configuration", () => {
  const saved = { monitors: {} };
  const baseline = { monitors: { new: { width: 40, visible: true } } };
  const draft = { monitors: { new: { width: 50, visible: true } } };
  assert.deepEqual(plain(applyLocalEdits(baseline, draft, saved)), draft);
});

test("in-flight local edits rebase onto a merged authoritative snapshot", () => {
  const submitted = { dock: { size: 48, enabled: true }, language: "en", list: ["a"] };
  const latestDraft = { dock: { size: 40, enabled: true }, language: "en", list: ["a","b"] };
  const authoritative = { dock: { size: 48, enabled: false }, language: "zh", list: ["a"] };
  assert.deepEqual(plain(applyLocalEdits(submitted, latestDraft, authoritative)), {
    dock: { size: 40, enabled: false }, language: "zh", list: ["a","b"],
  });
});

test("explicit deletions survive rebasing without discarding unrelated additions", () => {
  const base = { map: { remove: 1, keep: 2 } };
  const edited = { map: { keep: 2 } };
  const target = { map: { remove: 1, keep: 5, external: 3 } };
  assert.deepEqual(plain(applyLocalEdits(base, edited, target)), { map: { keep: 5, external: 3 } });
});

test("resource IDs cannot accidentally mutate an object's prototype", () => {
  const base = JSON.parse('{"map":{}}');
  const edited = JSON.parse('{"map":{"__proto__":{"enabled":true}}}');
  const target = JSON.parse('{"map":{"real":{"enabled":false}}}');
  const value = applyLocalEdits(base, edited, target);
  assert.ok(Object.hasOwn(value.map, "__proto__"));
  assert.equal(Object.getPrototypeOf(value.map), null);
  assert.equal(({} as { enabled?: boolean }).enabled, undefined);
});

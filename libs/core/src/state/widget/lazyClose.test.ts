import assert from "node:assert/strict";
import test from "node:test";
import { closeHiddenWindowIfCurrent, LatestVisibilityQueue } from "./lazyClose.ts";

test("a delayed visibility reply cannot close a widget that was shown again", async () => {
  let current = true;
  let resolve!: (visible: boolean) => void;
  let closed = 0;
  const visibility = new Promise<boolean>((r) => { resolve = r; });
  const pending = closeHiddenWindowIfCurrent(() => current, () => visibility, () => {
    closed++;
    return Promise.resolve();
  });
  // Native visibility was requested while hidden; a subsequent show invalidates that request.
  current = false;
  resolve(false);
  await pending;
  assert.equal(closed, 0);
});

test("only a still-current, actually hidden window closes", async () => {
  let queried = 0;
  let closed = 0;
  const isVisible = (visible: boolean): Promise<boolean> => { queried++; return Promise.resolve(visible); };
  const close = (): Promise<void> => { closed++; return Promise.resolve(); };
  await closeHiddenWindowIfCurrent(() => false, () => isVisible(false), close);
  assert.equal(queried, 0);
  await closeHiddenWindowIfCurrent(() => true, () => isVisible(true), close);
  assert.equal(closed, 0);
  await closeHiddenWindowIfCurrent(() => true, () => isVisible(false), close);
  assert.equal(closed, 1);
});


test("a newer show runs after an in-flight hide; obsolete queued intents are skipped", async () => {
  const queue = new LatestVisibilityQueue();
  let token = 1;
  let resolve!: () => void;
  const pending = new Promise<void>((r) => { resolve = r; });
  const calls: string[] = [];
  const hide = queue.run(() => token === 1, () => {
    calls.push("hide-start");
    return pending.then(() => { calls.push("hide-end"); });
  });
  await Promise.resolve();
  token = 2;
  const obsolete = queue.run(() => token === 2, () => { calls.push("obsolete"); return Promise.resolve(); });
  token = 3;
  const show = queue.run(() => token === 3, () => { calls.push("show"); return Promise.resolve(); });
  assert.deepEqual(calls, ["hide-start"]);
  resolve();
  await Promise.all([hide, obsolete, show]);
  assert.deepEqual(calls, ["hide-start", "hide-end", "show"]);
});

test("a failed native visibility request does not block later requests", async () => {
  const queue = new LatestVisibilityQueue();
  await assert.rejects(queue.run(() => true, () => Promise.reject(new Error("test error"))));
  let called = false;
  await queue.run(() => true, () => { called = true; return Promise.resolve(); });
  assert.equal(called, true);
});

import assert from "node:assert/strict";
import test from "node:test";
import { followVisibleFeed } from "./visibleFeed.ts";

test("hidden snapshot owner has no feed; reopening during fade retains it and closing releases it", () => {
  let listener: ((visible: boolean) => void) | null = null;
  const source = { visible: false, onVisibilityChange(callback: (visible: boolean) => void) {
    listener = callback;
    return () => { listener = null; };
  } };
  let retained = 0, released = 0;
  const feed = { retain() { retained++; return () => { released++; }; } };
  const jobs = new Map<number, () => void>();
  let id = 0;
  const cleanup = followVisibleFeed(source, feed, 250, {
    set(callback) { jobs.set(++id, callback); return id; },
    clear(handle) { jobs.delete(handle); },
  });
  const visible = (value: boolean) => { source.visible = value; listener?.(value); };
  const fire = () => { for (const [key, job] of jobs) { jobs.delete(key); job(); } };
  assert.equal(retained, 0);
  visible(true);
  assert.equal(retained, 1);
  visible(false);
  assert.equal(released, 0);
  visible(true);
  fire();
  assert.equal(released, 0);
  visible(false);
  fire();
  assert.equal(released, 1);
  visible(true);
  assert.equal(retained, 2);
  cleanup();
  assert.equal(released, 2);
  assert.equal(listener, null);
});

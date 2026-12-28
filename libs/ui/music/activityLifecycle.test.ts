import assert from "node:assert/strict";
import test from "node:test";
import { ActivitySubscriptions, mediaActivityAllowed } from "./activityLifecycle.ts";

test("shared activity watchers tear down only on the last release", () => {
  let starts = 0, stops = 0;
  const activity = new ActivitySubscriptions(() => { starts++; return () => { stops++; }; });
  const a = activity.retain(), b = activity.retain();
  a(); a();
  assert.deepEqual([starts, stops], [1, 0]);
  b();
  assert.deepEqual([starts, stops], [1, 1]);
  activity.retain()();
  assert.deepEqual([starts, stops], [2, 2]);
});

test("native widget hiding stops media even when document.hidden is stale", () => {
  assert.equal(mediaActivityAllowed(false, false, true), true);
  assert.equal(mediaActivityAllowed(false, false, false), false);
  assert.equal(mediaActivityAllowed(true, false, true), false);
  assert.equal(mediaActivityAllowed(false, true, true), false);
});


test("a failed initial activity registration does not poison the next retain", () => {
  let attempts = 0, stops = 0;
  const activity = new ActivitySubscriptions(() => {
    if (++attempts === 1) throw new Error("test failure");
    return () => { stops++; };
  });
  assert.throws(() => activity.retain(), /test failure/);
  activity.retain()();
  assert.deepEqual([attempts, stops], [2, 1]);
});

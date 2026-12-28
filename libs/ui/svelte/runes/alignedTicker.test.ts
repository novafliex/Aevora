import assert from "node:assert/strict";
import test from "node:test";
import { AlignedTicker } from "./alignedTicker.ts";

test("clock starts on demand, maintains alignment, and never re-arms after disposal", () => {
  let now = 61_234;
  let callback: (() => void) | null = null;
  let delay = 0, scheduled = 0;
  const cleared: number[] = [], times: number[] = [];
  const ticker = new AlignedTicker<number>({
    now: () => now,
    schedule: (cb, wait) => { callback = cb; delay = wait; return ++scheduled; },
    clear: (id) => cleared.push(id),
  }, (time) => times.push(time));
  assert.equal(scheduled, 0);
  ticker.start(60_000);
  assert.deepEqual(times, [61_234]);
  assert.equal(delay, 58_766);
  now = 120_123;
  (callback as unknown as () => void)();
  assert.deepEqual(times, [61_234, 120_123]);
  assert.equal(delay, 59_877);
  const stale = callback as unknown as () => void;
  ticker.stop();
  assert.deepEqual(cleared, [2]);
  stale();
  assert.equal(scheduled, 2);
  now = 123_456;
  ticker.start(1000);
  assert.equal(delay, 544);
  stale();
  assert.equal(scheduled, 3);
  ticker.stop();
  assert.deepEqual(cleared, [2, 3]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { SerialWorkQueue } from "./serialWorkQueue.ts";

test("failed writes do not poison later serial work and drain waits for it", async () => {
  const queue = new SerialWorkQueue();
  const writes: string[] = [];
  const first = queue.enqueue(() => { writes.push("first"); return Promise.reject(new Error("disk")); });
  const second = queue.enqueue(() => { writes.push("second"); return Promise.resolve(true); });
  await assert.rejects(first,/disk/);
  assert.equal(await second,true);
  await queue.drain();
  assert.deepEqual(writes,["first","second"]);
});

test("drain includes a new write queued while an older one is in flight", async () => {
  const queue = new SerialWorkQueue();
  let release!: () => void;
  const first = new Promise<void>((resolve) => { release = resolve; });
  let completed = false;
  queue.enqueue(() => first);
  const drained = queue.drain();
  queue.enqueue(() => { completed = true; return Promise.resolve(); });
  release();
  await drained;
  assert.ok(completed);
});

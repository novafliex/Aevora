import assert from "node:assert/strict";
import test from "node:test";
import { LatestSaveQueue } from "./latestSaveQueue.ts";

function gate() {
  let resolve!: () => void, reject!: (error: Error) => void;
  const promise = new Promise<void>((r, j) => { resolve = r; reject = j; });
  return { promise, resolve, reject };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("rapid edits are serialized and the last queued snapshot wins", async () => {
  const writes: { value: string; gate: ReturnType<typeof gate> }[] = [];
  const events: string[] = [];
  const queue = new LatestSaveQueue<string>((value) => {
    const g = gate(); writes.push({value,gate:g}); return g.promise;
  }, (state) => events.push(state));
  queue.submit("a"); queue.submit("b"); queue.submit("c");
  assert.deepEqual(writes.map((w) => w.value), ["a"]);
  writes[0]!.gate.resolve(); await tick();
  assert.deepEqual(writes.map((w) => w.value), ["a","c"]);
  writes[1]!.gate.resolve(); await tick();
  assert.deepEqual(events, ["saving","saved"]);
});

test("a failed latest snapshot remains retryable; a failed old snapshot never replaces a newer edit", async () => {
  const writes: {value:string; gate:ReturnType<typeof gate>}[] = [];
  const events: string[] = [];
  const queue = new LatestSaveQueue<string>((value) => {
    const g=gate(); writes.push({value,gate:g}); return g.promise;
  }, (state) => events.push(state));
  queue.submit("old"); queue.submit("new");
  writes[0]!.gate.reject(new Error("old")); await tick();
  assert.equal(writes[1]!.value, "new");
  writes[1]!.gate.reject(new Error("disk")); await tick();
  assert.equal(events.at(-1), "error");
  queue.retry();
  assert.equal(writes[2]!.value, "new");
  writes[2]!.gate.resolve(); await tick();
  assert.equal(events.at(-1), "saved");
});

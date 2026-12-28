import assert from "node:assert/strict";
import test from "node:test";
import { KeyedControlWriter } from "./controlWriter.ts";

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (reason: Error) => void } {
  let resolve!: () => void, reject!: (reason: Error) => void;
  const promise = new Promise<void>((r, j) => { resolve = r; reject = j; });
  return { promise, resolve, reject };
}
const flush = (): Promise<void> => new Promise((r) => setImmediate(r));
class FakeTimer {
  time = 0;
  jobs = new Map<number, { callback: () => void; delay: number }>();
  next = 1;
  now = (): number => this.time;
  schedule = (callback: () => void, delay: number): number => {
    const id = this.next++;
    this.jobs.set(id, { callback, delay });
    return id;
  };
  clear = (handle: number): void => { this.jobs.delete(handle); };
  run(): void {
    for (const [id, job] of this.jobs) {
      this.jobs.delete(id);
      this.time += job.delay;
      job.callback();
    }
  }
}

test("device writes are independent; each serializes the latest trailing value", async () => {
  const timer = new FakeTimer();
  const operations: Array<{ key: string; value: number; done: ReturnType<typeof deferred> }> = [];
  const writer = new KeyedControlWriter(100, (key, value) => {
    const done = deferred(); operations.push({ key, value, done }); return done.promise;
  }, (_key, error) => assert.fail(String(error)), timer);
  writer.set("screen-a", 10);
  writer.set("screen-a", 20);
  writer.set("screen-b", 80);
  writer.set("screen-a", 30);
  writer.set("screen-b", 90);
  assert.deepEqual(operations.map(({ key, value }) => [key, value]), [["screen-a", 10], ["screen-b", 80]]);
  operations[0]!.done.resolve();
  operations[1]!.done.resolve();
  await flush();
  timer.run();
  assert.deepEqual(operations.map(({ key, value }) => [key, value]), [["screen-a", 10], ["screen-b", 80], ["screen-a", 30], ["screen-b", 90]]);
  operations[2]!.done.resolve(); operations[3]!.done.resolve();
  await flush();
  assert.equal(writer.isPending("screen-a"), false);
  writer.flushAndDispose();
});

test("closing a panel flushes the last user action without a lingering timer", async () => {
  const timer = new FakeTimer();
  const operations: Array<{ value: number; done: ReturnType<typeof deferred> }> = [];
  const writer = new KeyedControlWriter(100, (_key, value) => {
    const done = deferred(); operations.push({ value, done }); return done.promise;
  }, (_key, error) => assert.fail(String(error)), timer);
  writer.set("volume", 10); writer.set("volume", 60);
  writer.flushAndDispose();
  assert.equal(timer.jobs.size, 0);
  operations[0]!.done.resolve(); await flush();
  assert.deepEqual(operations.map((o) => o.value), [10, 60]);
  operations[1]!.done.resolve(); await flush();
  assert.equal(timer.jobs.size, 0);
  writer.set("volume", 90);
  assert.equal(operations.length, 2);
});


test("an older failed hardware write cannot overwrite the latest action's result", async () => {
  const timer = new FakeTimer();
  const writes: Array<{ value: number; done: ReturnType<typeof deferred> }> = [];
  const errors: unknown[] = [];
  const writer = new KeyedControlWriter(100, (_key, value) => {
    const done = deferred(); writes.push({ value, done }); return done.promise;
  }, (_key, error) => errors.push(error), timer);
  writer.set("device", 10);
  writer.set("device", 90);
  writes[0]!.done.reject(new Error("old write failed"));
  await flush();
  assert.deepEqual(errors, []);
  timer.run();
  writes[1]!.done.reject(new Error("latest write failed"));
  await flush();
  assert.equal(errors.length, 1);
  assert.match(String(errors[0]), /latest write failed/);
  writer.flushAndDispose();
});

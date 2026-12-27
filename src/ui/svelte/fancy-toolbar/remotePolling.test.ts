import assert from "node:assert/strict";
import test from "node:test";
import { isSafeRemoteDataKey, pollingDelayMs, startRemotePolling } from "./remotePolling.ts";

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

class FakeTimer {
  jobs = new Map<number, { callback: () => void; delay: number }>();
  next = 1;
  schedule = (callback: () => void, delay: number): number => {
    const id = this.next++;
    this.jobs.set(id, { callback, delay });
    return id;
  };
  clear = (id: number): void => { this.jobs.delete(id); };
  run(delay: number): void {
    const entry = [...this.jobs].find(([, job]) => job.delay === delay);
    assert.ok(entry);
    this.jobs.delete(entry[0]);
    entry[1].callback();
  }
}
const flush = (): Promise<void> => new Promise((r) => setImmediate(r));

test("polling delays are bounded and an oversized interval never turns into a near-zero timer", () => {
  assert.equal(pollingDelayMs(null), null);
  assert.equal(pollingDelayMs(0), null);
  assert.equal(pollingDelayMs(-1), null);
  assert.equal(pollingDelayMs(Infinity), null);
  assert.equal(pollingDelayMs(0.1), 1000);
  assert.equal(pollingDelayMs(3), 3000);
  assert.equal(pollingDelayMs(4_294_967_295), 2_147_483_647);
});

test("remote data cannot replace prototype-related scope keys", () => {
  for (const key of ["__proto__", "constructor", "prototype"]) assert.equal(isSafeRemoteDataKey(key), false);
  assert.equal(isSafeRemoteDataKey("weather"), true);
});

test("requests do not overlap, and removal aborts in-flight work and ignores late data", async () => {
  const timer = new FakeTimer();
  const pending = [deferred<number>(), deferred<number>()];
  const signals: AbortSignal[] = [], values: number[] = [];
  const stop = startRemotePolling({
    intervalSeconds: 1, timer,
    fetch: (signal) => { signals.push(signal); return pending[signals.length - 1]!.promise; },
    onValue: (value) => values.push(value),
    onError: (error) => assert.fail(String(error)),
  });
  assert.equal(signals.length, 1);
  assert.deepEqual([...timer.jobs.values()].map((job) => job.delay), [30_000]);
  pending[0]!.resolve(1);
  await flush();
  assert.deepEqual(values, [1]);
  timer.run(1000);
  assert.equal(signals.length, 2);
  stop();
  assert.equal(signals[1]!.aborted, true);
  assert.equal(timer.jobs.size, 0);
  pending[1]!.resolve(2);
  await flush();
  assert.deepEqual(values, [1]);
  assert.equal(timer.jobs.size, 0);
});

test("a hung request is aborted at its deadline and retries only after settlement", async () => {
  const timer = new FakeTimer();
  const signals: AbortSignal[] = [], errors: unknown[] = [];
  const stop = startRemotePolling({
    intervalSeconds: 2, timer,
    fetch: (signal) => {
      signals.push(signal);
      return new Promise<number>((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
    },
    onValue: () => assert.fail("timed-out request produced a value"),
    onError: (error) => errors.push(error),
  });
  timer.run(30_000);
  await flush();
  assert.ok(signals[0]!.aborted);
  assert.equal(errors.length, 1);
  assert.equal(signals.length, 1);
  timer.run(2000);
  assert.equal(signals.length, 2);
  stop();
  await flush();
  assert.equal(errors.length, 1);
  assert.equal(timer.jobs.size, 0);
});

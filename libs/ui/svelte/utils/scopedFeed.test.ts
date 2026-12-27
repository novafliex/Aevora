import assert from "node:assert/strict";
import test from "node:test";
import { ScopedFeed } from "./scopedFeed.ts";

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test("shared consumers fetch and subscribe once, release only after the last owner", async () => {
  let subscriptions = 0, fetches = 0, unsubs = 0, resets = 0;
  const values: number[] = [];
  const feed = new ScopedFeed<number>({
    subscribe: () => { subscriptions++; return Promise.resolve(() => { unsubs++; }); },
    fetch: () => { fetches++; return Promise.resolve(42); },
    onValue: (value) => values.push(value),
    onReset: () => resets++,
    onError: (_kind, error) => assert.fail(String(error)),
  });
  const a = feed.retain(), b = feed.retain();
  await flush();
  assert.deepEqual([subscriptions, fetches, values], [1, 1, [42]]);
  a(); a();
  assert.equal(unsubs, 0);
  b();
  assert.deepEqual([unsubs, resets], [1, 1]);
  const c = feed.retain();
  await flush();
  assert.deepEqual([subscriptions, fetches, values], [2, 2, [42, 42]]);
  c();
  assert.deepEqual([unsubs, resets], [2, 2]);
});

test("release before acknowledgement disposes late subscriptions and ignores stale snapshots", async () => {
  const callbacks: Array<(value: number) => void> = [];
  const subscriptions = [deferred<() => void>(), deferred<() => void>()];
  const fetches = [deferred<number>(), deferred<number>()];
  const values: number[] = [];
  let unsubscribed = 0, fetchCount = 0;
  const feed = new ScopedFeed<number>({
    subscribe: (callback) => { callbacks.push(callback); return subscriptions[callbacks.length - 1]!.promise; },
    fetch: () => fetches[fetchCount++]!.promise,
    onValue: (value) => values.push(value),
    onReset: () => {},
    onError: (_kind, error) => assert.fail(String(error)),
  });
  const first = feed.retain();
  first();
  const second = feed.retain();
  callbacks[0]!(1);
  fetches[0]!.resolve(2);
  subscriptions[0]!.resolve(() => unsubscribed++);
  callbacks[1]!(3);
  fetches[1]!.resolve(4);
  subscriptions[1]!.resolve(() => unsubscribed++);
  await flush();
  assert.equal(unsubscribed, 1);
  assert.deepEqual(values, [3]);
  second();
  callbacks[1]!(5);
  assert.equal(unsubscribed, 2);
  assert.deepEqual(values, [3]);
});

test("initial fetch errors are reported without discarding a usable live subscription", async () => {
  let callback!: (value: number) => void;
  const errors: string[] = [], values: number[] = [];
  const feed = new ScopedFeed<number>({
    subscribe: (onValue) => { callback = onValue; return Promise.resolve(() => {}); },
    fetch: () => Promise.reject(new Error("fetch failed")),
    onValue: (value) => values.push(value),
    onReset: () => {},
    onError: (kind) => errors.push(kind),
  });
  const release = feed.retain();
  await flush();
  assert.deepEqual(errors, ["fetch"]);
  callback(8);
  assert.deepEqual(values, [8]);
  release();
});

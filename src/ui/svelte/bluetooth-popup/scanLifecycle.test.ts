import assert from "node:assert/strict";
import test from "node:test";
import { ScanLifecycle } from "./scanLifecycle.ts";

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => { open = resolve; });
  return { promise, open };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("hide and reopen during a start do not stop the newer visible scan", async () => {
  const start = gate();
  const calls: boolean[] = [];
  const scan = new ScanLifecycle((enabled) => { calls.push(enabled); return start.promise; }, () => {}, (error) => assert.fail(String(error)));
  const done = scan.setDesired(true);
  await tick();
  scan.setDesired(false);
  scan.setDesired(true);
  start.open();
  await done;
  assert.deepEqual(calls, [true]);
});

test("hiding while starting stops after the start settles; reopening during stop restarts", async () => {
  const start = gate(), stop = gate();
  const calls: boolean[] = [];
  const scan = new ScanLifecycle((enabled) => {
    calls.push(enabled);
    return enabled ? start.promise : stop.promise;
  }, () => {}, (error) => assert.fail(String(error)));
  const done = scan.setDesired(true);
  await tick();
  scan.setDesired(false);
  start.open();
  await tick();
  assert.deepEqual(calls, [true, false]);
  scan.setDesired(true);
  stop.open();
  await done;
  assert.deepEqual(calls, [true, false, true]);
});

test("failed start reports once and can retry on new intent", async () => {
  let calls = 0;
  const errors: unknown[] = [];
  const scan = new ScanLifecycle(() => {
    return ++calls === 1 ? Promise.reject(new Error("radio off")) : Promise.resolve();
  }, () => {}, (error) => errors.push(error));
  await scan.setDesired(true);
  assert.equal(calls, 1);
  assert.equal(errors.length, 1);
  await scan.setDesired(true);
  assert.equal(calls, 2);
});

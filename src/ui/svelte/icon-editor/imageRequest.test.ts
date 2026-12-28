import assert from "node:assert/strict";
import test from "node:test";
import { LatestImageRequest } from "./imageRequest.ts";

test("new selections cancel stale fetches and release old image URLs exactly once", () => {
  const requests = new LatestImageRequest();
  const released: string[] = [];
  const old = requests.begin();
  requests.addCleanup(old, () => released.push("abort old"));
  requests.addCleanup(old, () => released.push("revoke old"));
  const current = requests.begin();
  assert.deepEqual(released, ["abort old", "revoke old"]);
  assert.equal(requests.finish(old), false);
  requests.addCleanup(current, () => released.push("revoke current"));
  assert.equal(requests.finish(current), true);
  assert.equal(requests.finish(current), false);
  assert.deepEqual(released, ["abort old", "revoke old", "revoke current"]);
});

test("a resource registered by a stale callback is cleaned up immediately", () => {
  const requests = new LatestImageRequest();
  const old = requests.begin();
  const current = requests.begin();
  let released = 0;
  requests.addCleanup(old, () => released++);
  assert.equal(released, 1);
  assert.equal(requests.isCurrent(current), true);
  requests.cancel();
  assert.equal(requests.isCurrent(current), false);
});

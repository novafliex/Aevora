import assert from "node:assert/strict";
import test from "node:test";
import { shouldSwitchOutput, switchOutputRoles } from "./outputSwitch.ts";

test("a new selection is accepted, a busy or already selected device is ignored", () => {
  assert.equal(shouldSwitchOutput("headphones", "speakers", false), true);
  assert.equal(shouldSwitchOutput("speakers", "speakers", false), false);
  assert.equal(shouldSwitchOutput("headphones", "speakers", true), false);
  assert.equal(shouldSwitchOutput("", "speakers", false), false);
});

test("output selection updates both roles and restores multimedia on a partial failure", async () => {
  const calls: string[] = [];
  await switchOutputRoles("headphones", "speakers", (id, role) => { calls.push(`${id}:${role}`); return Promise.resolve(); });
  assert.deepEqual(calls, ["headphones:multimedia", "headphones:console"]);
  calls.length = 0;
  await assert.rejects(switchOutputRoles("headphones", "speakers", (id, role) => {
    calls.push(`${id}:${role}`);
    return role === "console" ? Promise.reject(new Error("role failed")) : Promise.resolve();
  }), /role failed/);
  assert.deepEqual(calls, ["headphones:multimedia", "headphones:console", "speakers:multimedia"]);
});

test("a failed first role does not trigger additional role changes", async () => {
  const calls: string[] = [];
  await assert.rejects(switchOutputRoles("headphones", "speakers", (id, role) => {
    calls.push(`${id}:${role}`);
    return Promise.reject(new Error("unavailable"));
  }), /unavailable/);
  assert.deepEqual(calls, ["headphones:multimedia"]);
});


test("a failed rollback remains visible rather than pretending the output switch recovered", async () => {
  await assert.rejects(switchOutputRoles("headphones", "speakers", (id, role) => {
    if (id === "speakers" || role === "console") return Promise.reject(new Error(`${id}:${role}`));
    return Promise.resolve();
  }), /switch and rollback failed/);
});

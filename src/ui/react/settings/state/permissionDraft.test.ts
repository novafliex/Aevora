import assert from "node:assert/strict";
import test from "node:test";
import { PermissionDraftModel } from "./permissionDraft.ts";

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("new permission notifications preserve unsaved edits but accept unrelated external revocations", () => {
  const model = new PermissionDraftModel({ a: {run:"allow"}, b: {run:"allow"} });
  model.set("a","run","deny");
  model.accept({ a: {run:"allow"}, b: {run:"deny"}, c: {run:"allow"} });
  assert.deepEqual(plain(model.value), { a:{run:"deny"}, b:{run:"deny"}, c:{run:"allow"} });
  assert.ok(model.dirty);
});

test("a newer reversal to the old baseline survives the older grant being acknowledged", () => {
  const model = new PermissionDraftModel({ a:{run:"deny"} });
  model.set("a","run","allow");
  const write = model.prepare()!;
  model.set("a","run","deny");
  model.accept({ a:{run:"deny"} });
  assert.ok(model.dirty);
  model.acknowledge(write,{ a:{run:"allow"} });
  assert.deepEqual(plain(model.value),{a:{run:"deny"}});
  assert.ok(model.dirty);
  const next=model.prepare()!;
  model.acknowledge(next,{ a:{run:"deny"} });
  assert.ok(!model.dirty);
});

test("server-filtered entries do not trigger endless saves and failures retain unsaved edits", () => {
  const model = new PermissionDraftModel<string>({});
  model.set("uninstalled","run","allow");
  const write=model.prepare()!;
  model.acknowledge(write,{});
  assert.ok(!model.dirty);
  model.set("a","run","deny");
  model.prepare();
  model.fail();
  assert.ok(model.dirty);
  assert.deepEqual(plain(model.value),{a:{run:"deny"}});
});

test("restore while an earlier save is active preserves the reversal", () => {
  const model = new PermissionDraftModel({a:{run:"deny"}});
  model.set("a","run","allow");
  const write=model.prepare()!;
  model.restore();
  model.acknowledge(write,{a:{run:"allow"}});
  assert.deepEqual(plain(model.value),{a:{run:"deny"}});
  assert.ok(model.dirty);
});

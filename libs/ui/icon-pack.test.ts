import test from "node:test";
import assert from "node:assert/strict";
import { iconPack, loadIcon } from "./icon-pack.ts";

test("icon packs accept only built-in names and share in-flight reads", async (t) => {
  const path = "/icons/LuHome.svg";
  const fetch = t.mock.method(globalThis, "fetch", (url: string) => {
    assert.equal(url, "/icons/" + iconPack("LuHome"));
    return Promise.resolve(Response.json({ LuHome: "<svg></svg>" }));
  });
  for (const bad of ["/icons/../x.svg", "https://example.org/", "/icons/x.svg?path"]) {
    await assert.rejects(loadIcon(bad));
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await Promise.all([loadIcon(path), loadIcon(path)]), ["<svg></svg>", "<svg></svg>"]);
  assert.equal(fetch.mock.callCount(), 1);
  await assert.rejects(loadIcon("/icons/toString.svg"));
});

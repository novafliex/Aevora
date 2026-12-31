import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { startDevServer } from "./build/server.ts";

test("development preview only listens on IPv4 loopback and excludes repository files", async (t) => {
  const server = startDevServer(0);
  t.after(() => server.close());
  await once(server, "listening");
  const { address, port } = server.address();
  assert.equal(address, "127.0.0.1");
  const response = await fetch("http://localhost:" + port + "/Cargo.toml");
  assert.equal(response.status, 404);
});

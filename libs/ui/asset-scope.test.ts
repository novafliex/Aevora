import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("asset protocol retains display assets but explicitly denies private profile storage", () => {
  const config = JSON.parse(readFileSync(new URL("../../src/tauri.conf.json", import.meta.url), "utf8")) as {
    app: { security: { assetProtocol: { enable: boolean; scope: { allow: string[]; deny: string[] } } } };
  };
  const { enable, scope } = config.app.security.assetProtocol;
  assert.equal(enable, true);
  for (const path of ["$RESOURCE/static/**", "$APPDATA/**", "$APPCACHE/**", "**/*.png", "**/*.webp"]) {
    assert.ok(scope.allow.includes(path), `display compatibility rule missing: ${path}`);
  }
  for (const path of [
    "$APPDATA/permissions.json", "$APPDATA/clipboard_history.bin", "$APPDATA/.backup",
    "$APPLOCALDATA/logs/**", "$APPCACHE/gpu/**", "$APPCACHE/no-gpu/**",
    "$APPCACHE/gpu-unstable/**", "$APPCACHE/no-gpu-unstable/**",
  ]) {
    assert.ok(scope.deny.includes(path), `private asset exclusion missing: ${path}`);
  }
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyRelease } from "./verify-release.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "aevora-stage-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "target", "release");
  mkdirSync(join(root, "src", "static"), { recursive: true });
  mkdirSync(join(stage, "static"), { recursive: true });
  for (const file of ["aevora.exe", "aevora-cli.exe", "aevora-service.exe", "aevora_hook.dll"]) writeFileSync(join(stage, file), "MZfixture");
  for (const file of ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"]) {
    writeFileSync(join(root, file), "fixture");
    writeFileSync(join(stage, file), "fixture");
  }
  writeFileSync(join(stage, "license-inventory.json"), JSON.stringify({ packages: [{ name: "fixture" }] }));
  writeFileSync(join(stage, "THIRD_PARTY_LICENSES.txt"), "fixture");
  for (const path of [join(root, "src", "static", "widget.js"), join(stage, "static", "widget.js")]) writeFileSync(path, "current");
  writeFileSync(join(stage, "SHA256SUMS"), createHash("sha256").update("current").digest("hex") + "  static/widget.js\n");
  return { root, stage };
}

test("verifies complete stage and manifest against actual source", (t) => {
  const { root, stage } = fixture(t);
  assert.deepEqual(verifyRelease(root, stage), { resources: 1, packages: 1 });
});

test("a self-consistent stale manifest and stage cannot omit a newly-added source resource", (t) => {
  const { root, stage } = fixture(t);
  writeFileSync(join(root, "src", "static", "new.js"), "new");
  assert.throws(() => verifyRelease(root, stage), /Source resource missing from manifest: static\/new.js/);
});

test("wrong source content and missing staged content are independently rejected", (t) => {
  const { root, stage } = fixture(t);
  writeFileSync(join(root, "src", "static", "widget.js"), "changed");
  assert.throws(() => verifyRelease(root, stage), /Stale source manifest/);
  writeFileSync(join(root, "src", "static", "widget.js"), "current");
  rmSync(join(stage, "static", "widget.js"));
  assert.throws(() => verifyRelease(root, stage), /Missing staged resources/);
});

test("removed source entry and modified stage do not pass", (t) => {
  const { root, stage } = fixture(t);
  rmSync(join(root, "src", "static", "widget.js"));
  assert.throws(() => verifyRelease(root, stage), /Manifest has removed source resources/);
  writeFileSync(join(root, "src", "static", "widget.js"), "current");
  writeFileSync(join(stage, "static", "widget.js"), "malicious");
  assert.throws(() => verifyRelease(root, stage), /static\/widget.js/);
});

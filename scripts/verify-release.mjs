// Validate the staging directory without starting any desktop or installer.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, lstatSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const stage = resolve(root, "target/release");
const read = (name) => readFileSync(resolve(stage, name));
for (const name of ["aevora.exe", "aevora-cli.exe", "aevora-service.exe", "aevora_hook.dll"]) {
  assert.equal(read(name).toString("ascii", 0, 2), "MZ", name);
}
for (const name of ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"]) {
  assert.ok(read(name).equals(readFileSync(resolve(root, name))), "Outdated " + name);
}
const inventory = JSON.parse(read("license-inventory.json"));
assert.ok(inventory.packages.length && read("THIRD_PARTY_LICENSES.txt").length);
for (const file of ["slu.exe", "slu-service.exe", "seelen-ui.exe", "sluhk.dll", "SHA256SUMS.sig"]) {
  assert.ok(!existsSync(resolve(stage, file)), "Stale build artifact " + file + ". Use a fresh clone.");
}
const expected = new Map();
for (const line of read("SHA256SUMS").toString().trim().split(/\r?\n/)) {
  const match = /^([0-9a-f]{64}) {2}(static\/.+)$/.exec(line);
  assert.ok(match && !expected.has(match[2]), "Invalid manifest entry " + line);
  expected.set(match[2], match[1]);
}

function walk(dir) {
  for (const name of readdirSync(resolve(stage, dir))) {
    const file = dir + "/" + name;
    const stats = lstatSync(resolve(stage, file));
    assert.ok(!stats.isSymbolicLink(), "Unexpected link " + file);
    if (stats.isDirectory()) {
      walk(file);
    } else {
      assert.ok(stats.isFile() && !/qrc2lrc\.exe$/i.test(file), "Unexpected file " + file);
      const bytes = read(file);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected.get(file), file);
      assert.ok(bytes.equals(readFileSync(resolve(root, "src", file))), "Stale " + file);
      expected.delete(file);
    }
  }
}
console.log("Checking", expected.size, "resources and", inventory.packages.length, "dependency entries");
walk("static");
assert.equal(expected.size, 0, "Missing " + [...expected.keys()].join(", "));

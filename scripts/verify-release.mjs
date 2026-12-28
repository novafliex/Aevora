// Validate the staging directory without starting any desktop or installer.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, lstatSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));

/** Check both source and stage against the embedded resource manifest. A stale
 * manifest plus stale stage must not pass when a source resource was added. */
export function verifyRelease(root = repoRoot, stage = resolve(root, "target/release")) {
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

  function walk(base, dir, visit) {
    const directory = lstatSync(resolve(base, dir));
    assert.ok(directory.isDirectory() && !directory.isSymbolicLink(), "Unexpected directory or link " + dir);
    for (const name of readdirSync(resolve(base, dir))) {
      const file = dir + "/" + name;
      const stats = lstatSync(resolve(base, file));
      assert.ok(!stats.isSymbolicLink(), "Unexpected link " + file);
      if (stats.isDirectory()) walk(base, file, visit);
      else {
        assert.ok(stats.isFile() && !/qrc2lrc\.exe$/i.test(file), "Unexpected file " + file);
        visit(file);
      }
    }
  }

  const source = resolve(root, "src");
  const remainingSource = new Set(expected.keys());
  walk(source, "static", (file) => {
    assert.ok(remainingSource.delete(file), "Source resource missing from manifest: " + file);
    const bytes = readFileSync(resolve(source, file));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), expected.get(file), "Stale source manifest: " + file);
  });
  assert.equal(remainingSource.size, 0, "Manifest has removed source resources: " + [...remainingSource.keys()].join(", "));

  const count = expected.size;
  walk(stage, "static", (file) => {
    assert.equal(createHash("sha256").update(read(file)).digest("hex"), expected.get(file), file);
    expected.delete(file);
  });
  assert.equal(expected.size, 0, "Missing staged resources: " + [...expected.keys()].join(", "));
  return { resources: count, packages: inventory.packages.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = verifyRelease();
  console.log("Verified", result.resources, "resources and", result.packages, "dependency entries");
}

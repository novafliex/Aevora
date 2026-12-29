import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

const OPTIONAL_WIDGETS: Record<string, string> = {
  "aevora-calendar": "@local/aevora-calendar",
  "aevora-focus": "@local/aevora-focus",
  "aevora-notes": "@local/aevora-notes",
  "aevora-performance": "@local/aevora-performance",
  "aevora-todo": "@local/aevora-todo",
  "aevora-workspace": "@local/aevora-workspace",
};

const REQUIRED_FILES = ["metadata.yml", "index.html", "index.js", "index.css"];

test("optional Aevora widgets are complete and bundled in static resources", () => {
  for (const [directory, expectedId] of Object.entries(OPTIONAL_WIDGETS)) {
    const widgetDir = join(repoRoot, "src", "static", "widgets", directory);
    for (const file of REQUIRED_FILES) {
      const path = join(widgetDir, file);
      assert.ok(existsSync(path), `missing ${directory}/${file}`);
      assert.ok(statSync(path).size > 0, `empty ${directory}/${file}`);
    }
    const metadata = readFileSync(join(widgetDir, "metadata.yml"), "utf8");
    assert.ok(
      metadata.includes(`id: "${expectedId}"`),
      `${directory}/metadata.yml must declare ${expectedId}`,
    );
    const html = readFileSync(join(widgetDir, "index.html"), "utf8");
    assert.ok(!/https?:\/\//i.test(html), `${directory}/index.html must not load remote assets`);

    const buildScript = join(
      repoRoot,
      "fliex",
      "desktop-widget-source",
      directory.replace(/^aevora-/, ""),
      "build.mjs",
    );
    const script = readFileSync(buildScript, "utf8");
    assert.ok(
      script.includes(`src/static/widgets/${directory}`),
      `${directory} build script must target src/static/widgets/${directory}`,
    );
  }
});

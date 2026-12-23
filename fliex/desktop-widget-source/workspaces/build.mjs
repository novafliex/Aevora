import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const widgetDir = resolve(here, "../../desktop-widgets/developer-shortcuts");

await mkdir(widgetDir, { recursive: true });

// Real Aevora widget: bundled ESM injected by the Seelen third-party widget loader.
await esbuild.build({
  entryPoints: [resolve(here, "main.ts")],
  bundle: true,
  format: "esm",
  minify: true,
  target: "esnext",
  platform: "browser",
  loader: { ".json": "json" },
  outfile: resolve(widgetDir, "index.js"),
  logLevel: "warning",
});

await copyFile(resolve(here, "index.html"), resolve(widgetDir, "index.html"));
await copyFile(resolve(here, "index.css"), resolve(widgetDir, "index.css"));
await copyFile(resolve(here, "metadata.yml"), resolve(widgetDir, "metadata.yml"));

// Browser harness used by automated UI verification (not deployed to the widget folder).
const harnessResult = await esbuild.build({
  entryPoints: [resolve(here, "harness.ts")],
  bundle: true,
  format: "esm",
  minify: false,
  target: "esnext",
  platform: "browser",
  loader: { ".json": "json" },
  outfile: resolve(here, "harness.bundle.js"),
  logLevel: "warning",
  metafile: true,
});

const outputs = Object.keys(harnessResult.metafile.outputs);
if (!outputs.some((file) => file.endsWith("harness.bundle.css"))) {
  const css = await readFile(resolve(here, "harness.bundle.css"), "utf8").catch(() => "");
  if (!css) {
    await writeFile(resolve(here, "harness.bundle.css"), "", "utf8");
  }
}

console.log("Built widget to", widgetDir);

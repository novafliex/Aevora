import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const widgetDir = resolve(here, "../../../src/static/widgets/aevora-performance");

await mkdir(widgetDir, { recursive: true });

await esbuild.build({
  entryPoints: [resolve(here, "main.ts")],
  bundle: true,
  format: "esm",
  minify: true,
  target: "esnext",
  platform: "browser",
  outfile: resolve(widgetDir, "index.js"),
  logLevel: "warning",
});

await copyFile(resolve(here, "index.html"), resolve(widgetDir, "index.html"));
await copyFile(resolve(here, "index.css"), resolve(widgetDir, "index.css"));
await copyFile(resolve(here, "metadata.yml"), resolve(widgetDir, "metadata.yml"));

console.log("Built performance widget to", widgetDir);

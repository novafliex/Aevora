import { startDevServer } from "./scripts/build/server.ts";

// A standalone preview can use an ephemeral port when Windows reserves 3579.
// Tauri development keeps its exact configured origin and never falls back.
const ephemeral = process.argv[2] === "--ephemeral";
const server = startDevServer(ephemeral ? 0 : undefined);
server.once("listening", () => {
  console.info("Aevora development UI ready on http://localhost:" + server.address().port);
});
server.once("error", (error) => {
  console.error("Cannot start Aevora preview:", error.message);
  if (!ephemeral) console.error("For a standalone preview use node serve-fliex.mjs --ephemeral");
  process.exitCode = 1;
});

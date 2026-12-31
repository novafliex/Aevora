import express from "express";
import { fileURLToPath } from "node:url";
import { DEV_SERVER_PORT, DIST_DIR } from "./config.ts";

// Both the build watcher and standalone preview must serve only this checkout's dist.
export function startDevServer(port = DEV_SERVER_PORT) {
  const app = express();
  app.use(express.static(fileURLToPath(new URL("../../" + DIST_DIR, import.meta.url))));
  return app.listen(port, "127.0.0.1");
}

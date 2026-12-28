import { webviewInfo } from "./_tauri";
import { emitTo, listen } from "@tauri-apps/api/event";

// important in case of unexpected crash like Out of Memory
void listen<string | null>(
  "internal::liveness-ping",
  ({ payload }) => {
    void emitTo(webviewInfo.rawLabel, "internal::liveness-pong", payload)
      .catch((error) => console.error("Failed to acknowledge liveness probe", error));
  },
  {
    target: {
      kind: "WebviewWindow",
      label: webviewInfo.rawLabel,
    },
  },
).catch((error) => console.error("Failed to register liveness probe listener", error));

// Replaces the Tauri backend with an in-memory recorder, so the dock logic can run under node.
export const calls = [];
const listeners = new Map();
let startMenuResponse = null;
let invokeOverride = null;
export const SeelenEvent = { StartMenuItemsChanged: "start-menu::items-changed" };
export function setStartMenuResponse(promise) {
  startMenuResponse = promise;
}
export function publishStubEvent(event, payload) {
  listeners.get(event)?.({ payload });
}
export function subscribe(event, callback) {
  listeners.set(event, callback);
  return Promise.resolve(() => { listeners.delete(event); });
}
export function reset() {
  calls.length = 0;
}
export const SeelenCommand = {
  TriggerWidget: "widget",
  Run: "run",
  WegToggleWindowState: "toggle",
  GetStartMenuItems: "start_menu",
  WegRevealHiddenWindows: "reveal",
  SendSystemTrayIconAction: "tray_action",
  WegResolveActivation: "resolve_activation",
};
export function setInvokeOverride(fn) {
  invokeOverride = fn;
}
export function defaultInvoke(command, args) {
  if (command === "reveal") return Promise.resolve(0);
  if (command === "resolve_activation") {
    const tray = args?.tray;
    if (Array.isArray(tray) && tray.length) return Promise.resolve({ kind: "tray", icons: tray });
    return Promise.resolve({ kind: "absent" });
  }
  if (command === "start_menu" && startMenuResponse) return startMenuResponse;
  return Promise.resolve([]);
}
export function invoke(command, args) {
  calls.push({ command, args });
  return invokeOverride ? invokeOverride(command, args) : defaultInvoke(command, args);
}

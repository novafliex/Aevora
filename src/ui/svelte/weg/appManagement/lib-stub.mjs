// Replaces the Tauri backend with an in-memory recorder, so the dock logic can run under node.
export const calls = [];
export function reset() {
  calls.length = 0;
}
export const SeelenCommand = {
  Run: "run",
  WegToggleWindowState: "toggle",
  GetStartMenuItems: "start_menu",
  WegRevealHiddenWindows: "reveal",
  SendSystemTrayIconAction: "tray_action",
};
export async function invoke(command, args) {
  calls.push({ command, args });
  if (command === "reveal") return 0;
  return [];
}

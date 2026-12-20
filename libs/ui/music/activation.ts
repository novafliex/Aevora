import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { SystrayIconAction, type MediaPlayer } from "@seelen-ui/lib/types";
import { basename, sameSource } from "./policy";

export async function activatePlayer(session: MediaPlayer) {
  const windows = await invoke(SeelenCommand.GetUserAppWindows);
  const name = basename(session.umid);
  const matches = windows.filter(w => sameSource(w.umid,session.umid) || (name.endsWith(".exe") && basename(w.process.path || "")===name));
  const window = matches.toSorted((a,b)=>b.lastForegroundAt-a.lastForegroundAt)[0];
  if(window){
    await invoke(SeelenCommand.WegToggleWindowState,{id:window.id,wasFocused:false});
    return;
  }
  const tray = await invoke(SeelenCommand.GetSystemTrayIcons);
  const icons = tray.filter(icon => name.endsWith(".exe") && basename(icon.executablePath) === name);
  if (icons.length === 1) {
    await invoke(SeelenCommand.SendSystemTrayIconAction, { id: icons[0]!.sessionId, action: SystrayIconAction.LeftClick });
    return;
  }
  if (icons.length > 1) throw new Error("Multiple tray icons for " + session.owner.name);
  const starts = await invoke(SeelenCommand.GetStartMenuItems);
  const entry = starts.find(a => sameSource(a.umid,session.umid) || (name.endsWith(".exe") && basename(a.target || "")===name));
  if(!entry) throw new Error("No verified launch entry for "+session.owner.name);
  await invoke(SeelenCommand.OpenFile,{path:entry.path});
}

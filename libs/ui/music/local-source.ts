import { invoke } from "@tauri-apps/api/core";
import type { MediaPlayer } from "@seelen-ui/lib/types";
import { basename, loadLyrics, parseLrc, trackKey } from "./policy";

const pending = new Map<string, Promise<string | null>>();
export function supportsQqLocalLyrics(session: MediaPlayer): boolean {
  return basename(session.umid) === "qqmusic.exe" && !!session.title && !!session.author;
}
/** Only local files in the current QQ Music cache are decoded by the native command. */
export async function getQqLyrics(session: MediaPlayer): Promise<string | null> {
  if (!supportsQqLocalLyrics(session) || loadLyrics(session).length) return null;
  const key=trackKey(session);
  const existing=pending.get(key);
  if(existing)return await existing;
  const promise=invoke<string|null>("get_local_qq_lyrics",{
    id:session.umid,title:session.title,artist:session.author,duration:Math.round(Number(session.timeline.end)/1e9)
  }).then(text=>text&&parseLrc(text).length>0?text:null).catch(()=>null).finally(()=>pending.delete(key));
  pending.set(key,promise);
  return await promise;
}

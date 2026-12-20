import type { MediaPlayer } from "@seelen-ui/lib/types";

export type DisplayMode = "song" | "lyrics" | "auto";
export interface MusicPrefs {
  defaultId: string;
  lockedId: string | null;
  manualId: string | null;
  mode: DisplayMode;
  hidden: boolean;
  offset: number;
}
export const preferenceKey = "fliex.music.preferences.v1";
export const preferenceEvent = "fliex::music-preferences";
export const preferenceRequestEvent = "fliex::music-preferences-request";
export const lyricImportEvent = "fliex::music-lyrics-import";
export const defaults: MusicPrefs = { defaultId: "QQMusic.exe", lockedId: null, manualId: null, mode: "song", hidden: false, offset: 0 };
export function loadPrefs(): MusicPrefs {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(preferenceKey) || "{}") }; }
  catch { return { ...defaults }; }
}
export function savePrefs(prefs: MusicPrefs) {
  const next=JSON.stringify(prefs);
  if(localStorage.getItem(preferenceKey)!==next)localStorage.setItem(preferenceKey,next);
}
export const normalized = (value = "") => value.trim().toLowerCase().replaceAll("\\", "/");
export const basename = (value = "") => normalized(value).split("/").at(-1) || "";
export function sameSource(a?: string | null, b?: string | null) {
  return !!a && !!b && (normalized(a) === normalized(b) || (basename(a).endsWith(".exe") && basename(a) === basename(b)));
}
const music = /^(qqmusic(\.exe)?|cloudmusic(\.exe)?|spotify(\.exe)?|kwmusic(\.exe)?|kugou(\.exe)?|applemusic(\.exe)?|music\.ui\.exe|spotifyab\.spotify.*|appleinc\.applemusic.*|tencent\.qqmusic.*|netease\.cloudmusic.*)$/i;
const browser = /^(chrome(\.exe)?|msedge(\.exe)?|firefox(\.exe)?|brave(\.exe)?|opera(\.exe)?|vivaldi(\.exe)?|microsoft\.microsoftedge.*)$/i;
export function sourceClass(id: string) {
  return music.test(basename(id)) ? "music" : browser.test(basename(id)) ? "browser" : "other";
}
export function chooseSource(sessions: MediaPlayer[], prefs: MusicPrefs, previous?: MediaPlayer | null) {
  const find = (id?: string | null) => sessions.find(s => sameSource(s.umid, id));
  return find(prefs.lockedId) ?? find(prefs.manualId) ?? find(prefs.defaultId) ??
    sessions.find(s => sourceClass(s.umid) === "music" && s.playing) ??
    (previous && sourceClass(previous.umid) === "music" ? find(previous.umid) : undefined) ??
    sessions.find(s => sourceClass(s.umid) === "music") ??
    sessions.find(s => sourceClass(s.umid) === "other" && s.playing) ??
    sessions.find(s => s.playing) ?? find(previous?.umid) ?? sessions[0] ?? null;
}
export function trackKey(session: MediaPlayer) {
  return JSON.stringify([normalized(session.umid), session.title, session.author, Math.round(Number(session.timeline.end) / 1e9)]);
}
export type Line = { at: number; text: string };
export function parseLrc(text: string): Line[] {
  const offset = Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0);
  const lines: Line[] = [];
  for (const row of text.split(/\r?\n/)) {
    const tags = [...row.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!tags.length) continue;
    const words = row.replace(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g, "").trim();
    for (const tag of tags) lines.push({ at: Math.max(0, Number(tag[1])*60000 + Number(tag[2])*1000 + Number((tag[3] || "").padEnd(3,"0")) + offset), text: words });
  }
  return lines.sort((a,b) => a.at-b.at);
}
export function linesAt(lines: Line[], position: number) {
  let lo=0, hi=lines.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(lines[mid]!.at<=position)lo=mid+1;else hi=mid;}
  return lo-1;
}
const lyricPrefix = "fliex.music.lyrics.v1:";
export function loadLyrics(session: MediaPlayer | null): Line[] {
  if (!session) return [];
  try { return JSON.parse(localStorage.getItem(lyricPrefix+trackKey(session)) || "[]"); }
  catch { return []; }
}
export function storeLyrics(session: MediaPlayer, text: string) {
  const lines = parseLrc(text);
  if(!lines.length) throw new Error("No synchronized timestamps found in this LRC file.");
  localStorage.setItem(lyricPrefix+trackKey(session),JSON.stringify(lines));
  return lines;
}
export function formatTime(milliseconds: number) {
  if(!Number.isFinite(milliseconds)||milliseconds<0)return "0:00";
  const seconds=Math.floor(milliseconds/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

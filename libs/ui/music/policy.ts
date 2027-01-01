import type { MediaPlayer } from "@seelen-ui/lib/types";

export type DisplayMode = "song" | "lyrics" | "auto";
export interface MusicPrefs {
  defaultId: string;
  lockedId: string | null;
  manualId: string | null;
  manualInstance?: string | null;
  mode: DisplayMode;
  hidden: boolean;
  offset: number;
}
export const preferenceKey = "fliex.music.preferences.v1";
export const preferenceEvent = "fliex::music-preferences";
export const preferenceRequestEvent = "fliex::music-preferences-request";
export const lyricImportEvent = "fliex::music-lyrics-import";
export const defaults: MusicPrefs = { defaultId: "QQMusic.exe", lockedId: null, manualId: null, manualInstance: null, mode: "song", hidden: false, offset: 0 };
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

/**
 * Stable per-session identity used by every UI surface and control request.
 * Windows only tells us the app id (umid); the native backend adds `instanceId`
 * so a replacement session of the same app is distinguishable from the old one.
 * Missing `instanceId` (older backend payloads) falls back to the app id only.
 */
export function sessionIdentity(session: Pick<MediaPlayer, "umid" | "instanceId">): string {
  return session.instanceId || normalized(session.umid);
}

/** Whether `a` and `b` denote the very same session instance. */
export function sameSession(
  a: Pick<MediaPlayer, "umid" | "instanceId"> | null | undefined,
  b: Pick<MediaPlayer, "umid" | "instanceId"> | null | undefined,
): boolean {
  if (!a || !b) return false;
  if (a.instanceId || b.instanceId) return sessionIdentity(a) === sessionIdentity(b);
  return sameSource(a.umid, b.umid);
}

/**
 * Finds the session precisely addressed by an earlier UI snapshot. A stale identity
 * (same app, different instance) or a vanished app returns `undefined`: callers must
 * not fall back to another source.
 */
export function findSession<T extends Pick<MediaPlayer, "umid" | "instanceId">>(
  sessions: T[],
  target: Pick<MediaPlayer, "umid" | "instanceId"> | null | undefined,
): T | undefined {
  if (!target) return undefined;
  if (target.instanceId || sessions.some((s) => s.instanceId)) {
    const id = sessionIdentity(target);
    return sessions.find((s) => sessionIdentity(s) === id);
  }
  return sessions.find((s) => sameSource(s.umid, target.umid));
}

export function chooseSource(sessions: MediaPlayer[], prefs: MusicPrefs, previous?: MediaPlayer | null) {
  const find = (id?: string | null) => sessions.find(s => sameSource(s.umid, id));
  const findManual = () => {
    if (!prefs.manualId) return undefined;
    if (prefs.manualInstance) {
      const pinned = sessions.find(
        s => sessionIdentity(s) === prefs.manualInstance && sameSource(s.umid, prefs.manualId),
      );
      if (pinned) return pinned;
    }
    return find(prefs.manualId);
  };
  return find(prefs.lockedId) ?? findManual() ?? find(prefs.defaultId) ??
    sessions.find(s => sourceClass(s.umid) === "music" && s.playing) ??
    (previous && sourceClass(previous.umid) === "music" ? find(previous.umid) : undefined) ??
    sessions.find(s => sourceClass(s.umid) === "music") ??
    sessions.find(s => sourceClass(s.umid) === "other" && s.playing) ??
    sessions.find(s => s.playing) ?? find(previous?.umid) ?? sessions[0] ?? null;
}

export function trackKey(session: MediaPlayer) {
  return JSON.stringify([sessionIdentity(session), normalized(session.umid), session.title, session.author, Math.round(Number(session.timeline.end) / 1e9)]);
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

/**
 * Normalized capability view. Prefers the backend's normalized `capabilities`; when an
 * older payload lacks them, derives them from the raw OS controls with the same rules:
 * unknown kind/timeline degrades to "not offered" instead of guessing.
 */
export interface SessionCapabilities {
  togglePlayPause: boolean;
  previous: boolean;
  next: boolean;
  seek: boolean;
  canShowLyrics: boolean;
  hasTimeline: boolean;
}

export function sessionCapabilities(session: MediaPlayer | null | undefined): SessionCapabilities {
  if (!session) {
    return { togglePlayPause: false, previous: false, next: false, seek: false, canShowLyrics: false, hasTimeline: false };
  }
  const raw = session.availableControls;
  const caps = session.capabilities;
  const timelineEnd = Number(session.timeline?.end);
  const timelineStart = Math.max(0, Number(session.timeline?.start) || 0);
  const hasTimeline = Number.isFinite(timelineEnd) && timelineEnd > timelineStart;
  const kind = session.kind ?? "unknown";
  const togglePlayPause = caps?.togglePlayPause
    ?? (raw.togglePlayPause || (session.playing ? raw.pause : raw.play));
  const seek = caps?.seek ?? (raw.seek && hasTimeline && kind !== "image");
  const canShowLyrics = caps?.lyrics
    ? caps.lyrics !== "none"
    : (isQqMusicId(session.umid) && kind === "music" && !!session.title && !!session.author && hasTimeline);
  return {
    togglePlayPause,
    previous: caps?.previous ?? raw.previous,
    next: caps?.next ?? raw.next,
    seek,
    canShowLyrics: canShowLyrics && hasTimeline,
    hasTimeline,
  };
}

/** App ids this UI is allowed to treat as QQ Music (lyrics source gating). */
export function isQqMusicId(umid: string): boolean {
  const id = basename(umid);
  return id === "qqmusic.exe" || id === "qqmusic" || id === "tencent.qqmusic";
}

export function formatTime(milliseconds: number) {
  if(!Number.isFinite(milliseconds)||milliseconds<0)return "0:00";
  const seconds=Math.floor(milliseconds/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

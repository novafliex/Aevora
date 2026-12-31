import type { MediaPlayer, MediaPlayerTimeline } from "@seelen-ui/lib/types";
import {
  chooseSource,
  findSession,
  sameSession,
  sessionIdentity,
  type MusicPrefs,
} from "libs/ui/music/policy.ts";

const NS_PER_MS = 1_000_000;

export interface MediaTimelineInfo {
  valid: boolean;
  startMs: number;
  endMs: number;
  positionMs: number;
}

/** Deduplicate sessions reported more than once; a playing duplicate wins. */
export function uniqueMediaSessions(sessions: MediaPlayer[]): MediaPlayer[] {
  const byKey = new Map<string, MediaPlayer>();
  for (const session of sessions) {
    const key = sessionIdentity(session);
    const previous = byKey.get(key);
    if (!previous || (!previous.playing && session.playing)) {
      byKey.set(key, session);
    }
  }
  return [...byKey.values()];
}

/**
 * Pick an explicit user choice first, then the shared source policy (locked/manual/default).
 * `selected` is the session identity the user clicked in the switcher; it only matches the
 * exact active instance, never a same-app replacement.
 */
export function pickActiveSession(
  sessions: MediaPlayer[],
  prefs: MusicPrefs,
  selectedKey?: string | null,
): MediaPlayer | null {
  const unique = uniqueMediaSessions(sessions);
  if (selectedKey) {
    const selected = unique.find((session) => sessionIdentity(session) === selectedKey);
    if (selected) return selected;
  }
  return chooseSource(unique, prefs) ?? null;
}

/** Whether the session the UI still points at is present among current sessions. */
export function sessionStillPresent(
  sessions: MediaPlayer[],
  target: Pick<MediaPlayer, "umid" | "instanceId"> | null | undefined,
): boolean {
  return !!findSession(sessions, target);
}

/** Unknown/live timelines never produce a usable duration or seek range. */
export function mediaTimelineInfo(timeline: MediaPlayerTimeline | null | undefined): MediaTimelineInfo {
  const start = Number(timeline?.start);
  const end = Number(timeline?.end);
  const position = Number(timeline?.position);
  const valid = Number.isFinite(start) && Number.isFinite(end) && end > start && end > 0;
  if (!valid) {
    return { valid: false, startMs: 0, endMs: 0, positionMs: 0 };
  }
  const startMs = Math.max(0, start / NS_PER_MS);
  const endMs = end / NS_PER_MS;
  const positionMs = Number.isFinite(position)
    ? Math.max(startMs, Math.min(endMs, position / NS_PER_MS))
    : startMs;
  return { valid: true, startMs, endMs, positionMs };
}

export function formatMediaTime(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "0:00";
  const total = Math.floor(milliseconds / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function sameSessionSnapshot(
  a: Pick<MediaPlayer, "umid" | "instanceId"> | null | undefined,
  b: Pick<MediaPlayer, "umid" | "instanceId"> | null | undefined,
): boolean {
  return sameSession(a, b);
}

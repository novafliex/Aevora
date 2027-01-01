import type { MediaPlayer } from "@seelen-ui/lib/types";
import { sessionIdentity } from "./policy.ts";

// GSMTC Position is sampled at LastUpdatedTime, a Windows.Foundation.DateTime
// (100 ns since 1601-01-01 UTC), not at the time the UI receives the event.
// https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessiontimelineproperties
// https://learn.microsoft.com/en-us/windows/desktop/api/windows.foundation/ns-windows-foundation-datetime
const WINDOWS_EPOCH_MS = 11_644_473_600_000;
const NS_PER_MS = 1_000_000;

export interface PlaybackSample {
  key: string;
  start: number;
  end: number;
  position: number;
  lastUpdatedTime: number;
  playing: boolean;
}

export interface PlaybackAnchor {
  sample: PlaybackSample;
  baseMs: number;
  atMs: number;
  startMs: number;
  endMs: number;
}

export function mediaPlaybackSample(player: MediaPlayer | null, playing = player?.playing ?? false): PlaybackSample | null {
  if (!player) return null;
  const timeline = player.timeline;
  return {
    key: JSON.stringify([sessionIdentity(player), player.umid, player.title, player.author]),
    start: timeline.start,
    end: timeline.end,
    position: timeline.position,
    lastUpdatedTime: timeline.lastUpdatedTime,
    playing,
  };
}

export function mediaTimestampMs(ticks: number, receivedAt: number): number {
  const value = ticks / 10_000 - WINDOWS_EPOCH_MS;
  // Missing, invalid, or future timestamps are not a usable interpolation anchor.
  return Number.isFinite(value) && value > 0 && value <= receivedAt ? value : receivedAt;
}

function milliseconds(value: number): number {
  return Number.isFinite(value) ? value / NS_PER_MS : 0;
}

function clampPosition(value: number, start: number, end: number): number {
  const lower = Math.max(0, start, Number.isFinite(value) ? value : 0);
  return end > start ? Math.min(end, lower) : lower;
}

export function playbackPositionMs(anchor: PlaybackAnchor | null, now: number): number {
  if (!anchor) return 0;
  const elapsed = anchor.sample.playing ? Math.max(0, now - anchor.atMs) : 0;
  return clampPosition(anchor.baseMs + elapsed, anchor.startMs, anchor.endMs);
}

/** Detect actual timeline/track updates, rather than every media metadata broadcast. */
export function timelineChanged(a: PlaybackAnchor | null, b: PlaybackSample | null): boolean {
  if (!a || !b) return !!a !== !!b;
  const prev = a.sample;
  return prev.key !== b.key || prev.start !== b.start || prev.end !== b.end
    || prev.position !== b.position || prev.lastUpdatedTime !== b.lastUpdatedTime;
}

export function updatePlaybackAnchor(previous: PlaybackAnchor | null, sample: PlaybackSample | null, now: number): PlaybackAnchor | null {
  if (!sample) return null;
  if (previous && !timelineChanged(previous, sample)) {
    if (previous.sample.playing === sample.playing) return previous;
    // An app may change playing/paused state without publishing a new timeline.
    // Freeze the interpolated position on pause, and resume from it rather than
    // adding the paused interval to the new position.
    return { ...previous, sample, baseMs: playbackPositionMs(previous, now), atMs: now };
  }
  const startMs = Math.max(0, milliseconds(sample.start));
  const endMs = Math.max(0, milliseconds(sample.end));
  const sameRawTimeline = previous && previous.sample.position === sample.position
    && previous.sample.lastUpdatedTime === sample.lastUpdatedTime;
  const oldTimelineOnNewTrack = sameRawTimeline && previous?.sample.key !== sample.key;
  const baseMs = clampPosition(oldTimelineOnNewTrack ? startMs : milliseconds(sample.position), startMs, endMs);
  const atMs = oldTimelineOnNewTrack || (previous?.sample.lastUpdatedTime === sample.lastUpdatedTime)
    ? now : mediaTimestampMs(sample.lastUpdatedTime, now);
  return { sample, baseMs, atMs, startMs, endMs };
}

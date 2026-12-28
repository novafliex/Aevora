import assert from "node:assert/strict";
import test from "node:test";
import { mediaTimestampMs, playbackPositionMs, updatePlaybackAnchor, timelineChanged, type PlaybackSample } from "./playbackClock.ts";

const now = 1_800_000_000_000;
const fileTime = (ms: number): number => (ms + 11_644_473_600_000) * 10_000;
const sample = (partial: Partial<PlaybackSample> = {}): PlaybackSample => ({
  key: "track-a", start: 0, end: 120e9, position: 20e9, lastUpdatedTime: fileTime(now - 5000), playing: true, ...partial,
});

test("Windows timeline snapshots are anchored at their actual update time, not receipt", () => {
  assert.equal(mediaTimestampMs(fileTime(now - 5000), now), now - 5000);
  const state = updatePlaybackAnchor(null, sample(), now);
  assert.equal(playbackPositionMs(state, now), 25000);
  const duplicate = updatePlaybackAnchor(state, sample(), now + 2000);
  assert.strictEqual(duplicate, state);
  assert.equal(playbackPositionMs(duplicate, now + 2000), 27000);
});

test("pause freezes an unchanged timeline and resume does not count paused time", () => {
  const playing = updatePlaybackAnchor(null, sample(), now);
  const paused = updatePlaybackAnchor(playing, sample({ playing: false }), now + 3000);
  assert.equal(playbackPositionMs(paused, now + 20000), 28000);
  const resumed = updatePlaybackAnchor(paused, sample(), now + 20000);
  assert.equal(playbackPositionMs(resumed, now + 21000), 29000);
});

test("an authoritative seek or track change replaces the old timeline", () => {
  const before = updatePlaybackAnchor(null, sample(), now);
  const soughtSample = sample({ position: 8e9, lastUpdatedTime: fileTime(now + 1000) });
  assert.equal(timelineChanged(before, soughtSample), true);
  const sought = updatePlaybackAnchor(before, soughtSample, now + 1000);
  assert.equal(playbackPositionMs(sought, now + 1000), 8000);
  const changed = updatePlaybackAnchor(sought, { ...soughtSample, key: "track-b" }, now + 1500);
  assert.equal(playbackPositionMs(changed, now + 1500), 0);
  assert.equal(updatePlaybackAnchor(changed, null, now + 2000), null);
});

test("missing or future time falls back to receipt; duration and clock rollback are bounded", () => {
  assert.equal(mediaTimestampMs(0, now), now);
  assert.equal(mediaTimestampMs(fileTime(now + 60_000), now), now);
  const anchor = updatePlaybackAnchor(null, sample({ lastUpdatedTime: 0, end: 21e9 }), now);
  assert.equal(playbackPositionMs(anchor, now - 1000), 20000);
  assert.equal(playbackPositionMs(anchor, now + 2000), 21000);
});

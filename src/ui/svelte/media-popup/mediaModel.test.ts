import assert from "node:assert/strict";
import test from "node:test";
import type { MediaPlayer } from "@seelen-ui/lib/types";
import { defaults } from "libs/ui/music/policy.ts";
import {
  formatMediaTime,
  mediaTimelineInfo,
  pickActiveSession,
  sessionStillPresent,
  uniqueMediaSessions,
} from "./mediaModel.ts";

function session(umid: string, playing = false, instanceId?: string): MediaPlayer {
  return {
    umid,
    title: umid,
    author: "author",
    thumbnail: null,
    owner: { name: umid },
    timeline: { start: 0, end: 180_000_000_000, position: 0, minSeek: 0, maxSeek: 180_000_000_000, lastUpdatedTime: 0 },
    playing,
    default: false,
    availableControls: {
      play: true, pause: true, stop: false, record: false, fastForward: false, rewind: false,
      previous: true, next: true, channelUp: false, channelDown: false, togglePlayPause: true,
      shuffle: false, repeat: false, playbackRate: false, seek: true,
    },
    ...(instanceId ? { instanceId } : {}),
  };
}

test("duplicate sessions are collapsed and the playing copy wins", () => {
  const result = uniqueMediaSessions([session("qq", false), session("spotify", true), session("qq", true)]);
  assert.deepEqual(result.map((item) => [item.umid, item.playing]), [["qq", true], ["spotify", true]]);
});

test("two sessions of the same app with different instance ids are both kept", () => {
  const result = uniqueMediaSessions([
    session("chrome.exe", true, "chrome.exe#1:a"),
    session("chrome.exe", false, "chrome.exe#2:b"),
  ]);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((s) => s.instanceId), ["chrome.exe#1:a", "chrome.exe#2:b"]);
});

test("explicit session selection wins, otherwise source policy is used", () => {
  const sessions = [session("chrome.exe", true), session("QQMusic.exe", false)];
  assert.equal(pickActiveSession(sessions, defaults, "chrome.exe")?.umid, "chrome.exe");
  assert.equal(pickActiveSession(sessions, defaults)?.umid, "QQMusic.exe");
});

test("an explicit switcher selection is tied to the exact session identity", () => {
  const replacement = session("chrome.exe", false, "chrome.exe#2:b");
  const qq = session("QQMusic.exe", false);
  // The selection key is the full identity; the replacement must not inherit it.
  assert.equal(pickActiveSession([replacement, qq], defaults, "chrome.exe#1:a")?.umid, "QQMusic.exe");
  assert.equal(pickActiveSession([replacement, qq], defaults, "chrome.exe#2:b")?.umid, "chrome.exe");
});

test("session presence checks never match a same-app replacement", () => {
  const old = session("QQMusic.exe", true, "QQMusic.exe#1:a");
  assert.equal(sessionStillPresent([session("QQMusic.exe", true, "QQMusic.exe#2:b")], old), false);
  assert.equal(sessionStillPresent([old], old), true);
});

test("unknown or live timelines are invalid and never show negative times", () => {
  assert.equal(mediaTimelineInfo({ start: 0, end: 0, position: 0, minSeek: 0, maxSeek: 0, lastUpdatedTime: 0 }).valid, false);
  assert.equal(mediaTimelineInfo({ start: 0, end: -1, position: -1, minSeek: 0, maxSeek: 0, lastUpdatedTime: 0 }).valid, false);
  const info = mediaTimelineInfo({ start: 0, end: 180_000_000_000, position: 30_000_000_000, minSeek: 0, maxSeek: 0, lastUpdatedTime: 0 });
  assert.deepEqual(info, { valid: true, startMs: 0, endMs: 180000, positionMs: 30000 });
  assert.equal(formatMediaTime(-1), "0:00");
  assert.equal(formatMediaTime(Number.NaN), "0:00");
  assert.equal(formatMediaTime(65_000), "1:05");
  assert.equal(formatMediaTime(3_665_000), "1:01:05");
});

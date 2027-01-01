import assert from "node:assert/strict";
import test from "node:test";
import { MediaPlayerKind, MediaPlayerLyricsCapability, type MediaPlayer } from "@seelen-ui/lib/types";
import {
  chooseSource,
  defaults,
  findSession,
  isQqMusicId,
  loadPrefs,
  savePrefs,
  sameSession,
  sessionCapabilities,
  sessionIdentity,
  trackKey,
} from "libs/ui/music/policy.ts";
import { mediaPlaybackSample } from "./playbackClock.ts";

function session(overrides: Partial<MediaPlayer> & { umid: string }): MediaPlayer {
  return {
    title: "title",
    author: "author",
    thumbnail: null,
    owner: { name: overrides.umid },
    timeline: { start: 0, end: 180_000_000_000, position: 0, minSeek: 0, maxSeek: 180_000_000_000, lastUpdatedTime: 0 },
    playing: false,
    default: false,
    availableControls: {
      play: true, pause: true, stop: false, record: false, fastForward: false, rewind: false,
      previous: true, next: true, channelUp: false, channelDown: false, togglePlayPause: true,
      shuffle: false, repeat: false, playbackRate: false, seek: true,
    },
    ...overrides,
  };
}

test("session identity prefers the backend instance key over the app id", () => {
  const a = session({ umid: "QQMusic.exe", instanceId: "QQMusic.exe#1:a" });
  const b = session({ umid: "QQMusic.exe", instanceId: "QQMusic.exe#2:b" });
  assert.equal(sessionIdentity(a), "QQMusic.exe#1:a");
  assert.equal(sameSession(a, b), false);
  assert.equal(sameSession(a, { ...a }), true);
  // legacy payloads without an instance key compare by app id
  assert.equal(sameSession(session({ umid: "QQMusic.exe" }), session({ umid: "qqmusic.exe" })), true);
});

test("a stale session target never resolves to a same-app replacement", () => {
  const old = session({ umid: "QQMusic.exe", instanceId: "QQMusic.exe#1:a" });
  const replacement = session({ umid: "QQMusic.exe", instanceId: "QQMusic.exe#2:b" });
  assert.equal(findSession([replacement], old), undefined);
  assert.equal(findSession([replacement], replacement), replacement);
  // a different app is never matched either
  assert.equal(findSession([session({ umid: "chrome.exe", instanceId: "chrome.exe#3:c" })], old), undefined);
});

test("chooseSource keeps the user's manual source and only falls back when the app vanishes", () => {
  const chrome = session({ umid: "chrome.exe", instanceId: "chrome.exe#1", playing: true });
  const qq = session({ umid: "QQMusic.exe", instanceId: "QQMusic.exe#1", playing: false });
  const manual = { ...defaults, manualId: "chrome.exe" };
  assert.equal(chooseSource([chrome, qq], manual)?.umid, "chrome.exe");
  // manual source still present as a different session instance of the same app: keep app
  const replacement = session({ umid: "chrome.exe", instanceId: "chrome.exe#2", playing: true });
  assert.equal(chooseSource([replacement, qq], manual)?.umid, "chrome.exe");
  // manual source gone entirely: fall back to the policy default
  assert.equal(chooseSource([qq], manual)?.umid, "QQMusic.exe");
});

test("capabilities degrade safely for unknown sources and gate lyrics", () => {
  const unknown = session({ umid: "unknown.exe" });
  const caps = sessionCapabilities(unknown);
  assert.equal(caps.seek, true); // legacy payload: raw OS control + duration
  assert.equal(caps.canShowLyrics, false);

  const music = session({
    umid: "chrome.exe",
    kind: MediaPlayerKind.music,
    capabilities: { play: true, pause: true, togglePlayPause: true, previous: false, next: true, seek: false, lyrics: MediaPlayerLyricsCapability.none },
    instanceId: "chrome.exe#1",
  });
  const musicCaps = sessionCapabilities(music);
  assert.equal(musicCaps.seek, false);
  assert.equal(musicCaps.canShowLyrics, false);

  const qq = session({
    umid: "QQMusic.exe",
    instanceId: "QQMusic.exe#1",
    kind: MediaPlayerKind.music,
    capabilities: { play: true, pause: true, togglePlayPause: true, previous: true, next: true, seek: true, lyrics: MediaPlayerLyricsCapability.qqLocalCache },
  });
  assert.equal(sessionCapabilities(qq).canShowLyrics, true);
  assert.equal(sessionCapabilities(qq).togglePlayPause, true);

  const video = session({
    umid: "QQMusic.exe",
    instanceId: "QQMusic.exe#2",
    kind: MediaPlayerKind.video,
    capabilities: { play: true, pause: true, togglePlayPause: true, previous: true, next: true, seek: false, lyrics: MediaPlayerLyricsCapability.none },
  });
  assert.equal(sessionCapabilities(video).canShowLyrics, false);
  assert.equal(sessionCapabilities(video).seek, false);
});

test("only QQ Music app ids qualify for the QQ lyrics source", () => {
  assert.equal(isQqMusicId("QQMusic.exe"), true);
  assert.equal(isQqMusicId("C:/Program Files/Tencent/QQMusic.exe"), true);
  assert.equal(isQqMusicId("Tencent.QQMusic"), true);
  assert.equal(isQqMusicId("chrome.exe"), false);
  assert.equal(isQqMusicId("QQMusic.exe.backup"), false);
});

test("manual choice pins the second instance even after reordering and pause", () => {
  const a = session({ umid: "chrome.exe", instanceId: "chrome.exe#1", playing: true });
  const b = session({ ...a, instanceId: "chrome.exe#2", playing: false });
  const prefs = { ...defaults, manualId: a.umid, manualInstance: b.instanceId };
  assert.equal(chooseSource([a,b], prefs), b);
  assert.equal(chooseSource([b,a], prefs), b);
  assert.equal(chooseSource([a], prefs), a);
});

test("same metadata in two sessions must reset the playback clock and pending work", () => {
  const a = session({ umid: "chrome.exe", instanceId: "chrome.exe#1" });
  const b = session({ ...a, instanceId: "chrome.exe#2" });
  assert.notEqual(trackKey(a), trackKey(b));
  assert.notEqual(mediaPlaybackSample(a)?.key, mediaPlaybackSample(b)?.key);
});

test("explicit play and pause are independent, and a reversed timeline is not seekable", () => {
  const p = session({ umid: "unknown" });
  p.availableControls.togglePlayPause = false;
  p.availableControls.pause = false;
  assert.equal(sessionCapabilities(p).togglePlayPause, true);
  p.playing = true;
  assert.equal(sessionCapabilities(p).togglePlayPause, false);
  p.availableControls.pause = true;
  p.timeline.start = p.timeline.end + 1;
  assert.equal(sessionCapabilities(p).seek, false);
});

test("preferences remain backward compatible", () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  (globalThis as unknown as { localStorage: typeof fake }).localStorage = fake;
  store.set("fliex.music.preferences.v1", JSON.stringify({ mode: "song", offset: 250 }));
  const loaded = loadPrefs();
  assert.equal(loaded.mode, "song");
  assert.equal(loaded.offset, 250);
  // unknown/missing fields keep their defaults
  assert.equal(loaded.lockedId, null);
  savePrefs({ ...loaded, mode: "lyrics", manualId: "chrome.exe" });
  assert.equal(loadPrefs().manualId, "chrome.exe");
  assert.equal(loadPrefs().mode, "lyrics");
});

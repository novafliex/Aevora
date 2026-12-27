<script lang="ts">
  import { activity } from "libs/ui/music/activity.svelte";
  const screen = activity();

  import type { MediaPlayer } from "@seelen-ui/lib/types";
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { nanosecondsToPlayingTime } from "libs/ui/utils";
  import { onDestroy, untrack } from "svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import { trackKey } from "libs/ui/music/policy";
  import { mediaPlaybackSample, playbackPositionMs, updatePlaybackAnchor, type PlaybackAnchor } from "libs/ui/music/playbackClock";

  interface Props {
    session: MediaPlayer;
  }

  let { session }: Props = $props();

  const NS_PER_SECOND = 1_000_000_000;
  const NS_PER_MS = 1_000_000;

  let isSeeking = $state(false);
  let seekingPositionSeconds = $state(0);
  let seekingTrackKey: string | null = null;

  let anchor = $state.raw<PlaybackAnchor | null>(null);
  let now = $state(Date.now());

  $effect(() => {
    const sample = mediaPlaybackSample(session);
    const timestamp = Date.now();
    const previous = untrack(() => anchor);
    const next = updatePlaybackAnchor(previous, sample, timestamp);
    if (next !== previous) { anchor = next; now = timestamp; }
  });

  $effect(() => {
    const playback = anchor;
    if (!screen.active || !playback?.sample.playing) return;
    now = Date.now();
    const interval = setInterval(() => {
      const timestamp = Date.now();
      now = timestamp;
      if (playback.endMs > playback.startMs && playbackPositionMs(playback, timestamp) >= playback.endMs) clearInterval(interval);
    }, 500);
    return () => clearInterval(interval);
  });

  const livePosition = $derived(playbackPositionMs(anchor, now) * NS_PER_MS);

  const position = $derived(
    isSeeking ? seekingPositionSeconds * NS_PER_SECOND : livePosition,
  );

  const writer = createControlWriter(200, (key, positionSeconds) => {
    const [id, track] = JSON.parse(key) as [string, string];
    // A queued scrub must not be sent to a newly selected source or song.
    if (trackKey(session) !== track) return Promise.resolve();
    return invoke(SeelenCommand.MediaSeek, { id, position: Math.round(positionSeconds * NS_PER_SECOND) });
  }, (_key, error) => console.error(error));
  onDestroy(() => writer.flushAndDispose());

  function onSeekInput(e: Event & { currentTarget: HTMLInputElement }) {
    const track = trackKey(session);
    seekingTrackKey ??= track;
    if (seekingTrackKey !== track) return;
    isSeeking = true;
    seekingPositionSeconds = Number(e.currentTarget.value);
    writer.set(JSON.stringify([session.umid, track]), seekingPositionSeconds);
  }

  function onSeekCommit() {
    isSeeking = false;
    seekingTrackKey = null;
  }
</script>

<div class="media-session-progress">
  <span class="media-session-time">{nanosecondsToPlayingTime(position)}</span>
  <input
    type="range"
    disabled={!session.availableControls.seek || session.timeline.end <= session.timeline.start}
    class="media-session-progress-bar"
    min={Math.floor(session.timeline.start / NS_PER_SECOND)}
    max={Math.ceil(session.timeline.end / NS_PER_SECOND)}
    step={1}
    value={Math.round(position / NS_PER_SECOND)}
    oninput={onSeekInput}
    onchange={onSeekCommit}
    onpointercancel={onSeekCommit}
    onblur={onSeekCommit}
  />
  <span class="media-session-time">{nanosecondsToPlayingTime(session.timeline.end)}</span>
</div>

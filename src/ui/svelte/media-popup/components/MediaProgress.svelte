<script lang="ts">
  import { activity } from "libs/ui/music/activity.svelte";
  const screen = activity();

  import type { MediaPlayer } from "@seelen-ui/lib/types";
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { nanosecondsToPlayingTime } from "libs/ui/utils";
  import { throttle } from "lodash";
  import { untrack } from "svelte";
  import { mediaPlaybackSample, playbackPositionMs, updatePlaybackAnchor, type PlaybackAnchor } from "libs/ui/music/playbackClock";

  interface Props {
    session: MediaPlayer;
  }

  let { session }: Props = $props();

  const NS_PER_SECOND = 1_000_000_000;
  const NS_PER_MS = 1_000_000;

  let isSeeking = $state(false);
  let seekingPositionSeconds = $state(0);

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

  const onSeek = throttle((positionSeconds: number) => {
    const position = Math.round(positionSeconds * NS_PER_SECOND);
    invoke(SeelenCommand.MediaSeek, { id: session.umid, position }).catch(console.error);
  }, 200);

  function onSeekInput(e: Event & { currentTarget: HTMLInputElement }) {
    isSeeking = true;
    seekingPositionSeconds = Number(e.currentTarget.value);
    onSeek(seekingPositionSeconds);
  }

  function onSeekCommit() {
    isSeeking = false;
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
  />
  <span class="media-session-time">{nanosecondsToPlayingTime(session.timeline.end)}</span>
</div>

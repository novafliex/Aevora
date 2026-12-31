<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import type { MediaPlayer } from "@seelen-ui/lib/types";
  import { onDestroy, untrack } from "svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import { sessionCapabilities, sessionIdentity, trackKey } from "libs/ui/music/policy";
  import { mediaPlaybackSample, playbackPositionMs, updatePlaybackAnchor, type PlaybackAnchor } from "libs/ui/music/playbackClock";
  import { formatMediaTime, mediaTimelineInfo } from "../mediaModel.ts";
  import { getPlaybackClock } from "../state.svelte";

  interface Props {
    session: MediaPlayer;
  }

  let { session }: Props = $props();
  const screen = getPlaybackClock();

  let isSeeking = $state(false);
  let seekingPositionSeconds = $state(0);
  let seekingTrackKey: string | null = null;
  let anchor = $state.raw<PlaybackAnchor | null>(null);

  const timeline = $derived(mediaTimelineInfo(session.timeline));
  const capabilities = $derived(sessionCapabilities(session));
  const seekable = $derived(capabilities.seek && timeline.valid);

  $effect(() => {
    const sample = mediaPlaybackSample(session);
    const timestamp = Date.now();
    const previous = untrack(() => anchor);
    const next = updatePlaybackAnchor(previous, sample, timestamp);
    if (next !== previous) anchor = next;
  });

  const livePositionMs = $derived(playbackPositionMs(anchor, screen.now));
  const positionMs = $derived(
    isSeeking ? Math.max(0, seekingPositionSeconds * 1000) : livePositionMs,
  );
  const progressPercent = $derived.by(() => {
    if (!timeline.valid) return 0;
    return Math.max(0, Math.min(100, ((positionMs - timeline.startMs) / (timeline.endMs - timeline.startMs)) * 100));
  });

  const writer = createControlWriter(
    200,
    (key, positionSeconds) => {
      const [id, instanceId, track] = JSON.parse(key) as [string, string, string];
      // A queued scrub must not be sent to a newly selected source, session instance or
      // song; stale queued requests are dropped instead of retargeted.
      if (!instanceId || !session) return Promise.resolve();
      if (trackKey(session) !== track || sessionIdentity(session) !== instanceId) return Promise.resolve();
      if (session.umid !== id) return Promise.resolve();
      return invoke(SeelenCommand.MediaSeek, {
        id,
        instanceId,
        position: Math.round(positionSeconds * 1_000_000_000),
      });
    },
    (_key, error) => console.error(error),
  );
  onDestroy(() => writer.flushAndDispose());

  function onSeekInput(e: Event & { currentTarget: HTMLInputElement }) {
    if (!seekable) return;
    const track = trackKey(session);
    seekingTrackKey ??= track;
    if (seekingTrackKey !== track) return;
    isSeeking = true;
    seekingPositionSeconds = Number(e.currentTarget.value);
    writer.set(JSON.stringify([session.umid, sessionIdentity(session), track]), seekingPositionSeconds);
  }

  function onSeekCommit() {
    isSeeking = false;
    seekingTrackKey = null;
  }
</script>

{#if timeline.valid}
  <div class="media-progress" class:media-progress-static={!seekable}>
    <div class="media-progress-track">
      {#if seekable}
        <input
          type="range"
          class="aevora-range media-progress-range"
          style:--aevora-progress={`${progressPercent}%`}
          min={timeline.startMs / 1000}
          max={timeline.endMs / 1000}
          step={1}
          value={Math.round(positionMs / 1000)}
          aria-label="播放进度"
          oninput={onSeekInput}
          onchange={onSeekCommit}
          onpointercancel={onSeekCommit}
          onblur={onSeekCommit}
        />
      {:else}
        <div class="media-progress-readonly" aria-hidden="true">
          <span style:width={`${progressPercent}%`}></span>
        </div>
      {/if}
    </div>
    <div class="media-progress-times">
      <span>{formatMediaTime(positionMs)}</span>
      <span>{formatMediaTime(timeline.endMs)}</span>
    </div>
  </div>
{/if}

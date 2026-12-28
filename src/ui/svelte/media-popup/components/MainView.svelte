<script lang="ts">
  import { activity } from "libs/ui/music/activity.svelte";
  import { globalState, setPlaybackClock } from "../state.svelte";
  import { t } from "../i18n";
  import VolumeControl from "./VolumeControl.svelte";
  import MediaDevice from "./MediaDevice.svelte";
  import MediaPlayer from "./MediaPlayer.svelte";
  import MusicDetail from "./MusicDetail.svelte";

  const screen = activity();
  let now = $state(Date.now());
  setPlaybackClock({
    get active() { return screen.active; },
    get now() { return now; },
  });

  const ticking = $derived(screen.active && globalState.sessions.some(session => session.playing));
  $effect(() => {
    if (!ticking) return;
    now = Date.now();
    const timer = setInterval(() => { now = Date.now(); }, 250);
    return () => clearInterval(timer);
  });

  function setViewDeviceId(id: string) {
    globalState.selectedDeviceId = id;
    globalState.view = "mixer";
  }
</script>

<div class="media-main-view">
  <MusicDetail />
  {#if globalState.defaultOutput || globalState.defaultInput}
    <span class="media-control-label">
      {$t("default_multimedia_volume")}
    </span>

    {#if globalState.defaultOutput}
      <VolumeControl
        value={globalState.defaultOutput.volume}
        deviceId={globalState.defaultOutput.id}
        icon="IoVolumeHighOutline"
        mutedIcon="IoVolumeMuteOutline"
        muted={globalState.defaultOutput.muted}
        onRightAction={() => setViewDeviceId(globalState.defaultOutput!.id)}
      />
    {/if}

    {#if globalState.defaultInput}
      <VolumeControl
        value={globalState.defaultInput.volume}
        deviceId={globalState.defaultInput.id}
        icon="IoMicOutline"
        mutedIcon="IoMicOffOutline"
        muted={globalState.defaultInput.muted}
        onRightAction={() => setViewDeviceId(globalState.defaultInput!.id)}
      />
    {/if}
  {/if}

  {#if globalState.outputs.length > 0}
    <span class="media-control-label">
      {$t("output_devices")}
    </span>
    <div class="media-device-group">
      {#each globalState.outputs as device (device.id)}
        <MediaDevice {device} {setViewDeviceId} />
      {/each}
    </div>
  {/if}

  {#if globalState.inputs.length > 0}
    <span class="media-control-label">
      {$t("input_devices")}
    </span>
    <div class="media-device-group">
      {#each globalState.inputs as device (device.id)}
        <MediaDevice {device} {setViewDeviceId} />
      {/each}
    </div>
  {/if}

  {#if globalState.sessions.length > 0}
    <span class="media-control-label">{$t("players")}</span>
    <div class="media-control-session-list">
      {#each globalState.sessions as session (session.umid)}
        <MediaPlayer {session} />
      {/each}
    </div>
  {/if}
</div>

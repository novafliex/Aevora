<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import type { WidgetId } from "@seelen-ui/lib/types";
  import { onDestroy } from "svelte";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import Slider from "libs/ui/svelte/popover/Slider.svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import { state as appState } from "../state.svelte";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const defaultOutput = $derived(appState.mediaOutputs.find((device) => device.isDefaultMultimedia));

  let outputVolume = $state(0);
  let errorMessage = $state<string | null>(null);

  const writer = createControlWriter(
    100,
    (deviceId, level) => invoke(SeelenCommand.SetVolumeLevel, { deviceId, sessionId: null, level }),
    (deviceId, error) => {
      console.error(error);
      if (defaultOutput?.id === deviceId) outputVolume = Math.round(defaultOutput.volume * 100);
      errorMessage = L("音量调节失败", "Volume change failed") + `: ${error instanceof Error ? error.message : String(error)}`;
    },
  );
  onDestroy(() => writer.flushAndDispose());

  $effect(() => {
    const actual = Math.round((defaultOutput?.volume ?? 0) * 100);
    if (!defaultOutput || !writer.isPending(defaultOutput.id)) outputVolume = actual;
  });

  async function toggleMute() {
    if (!defaultOutput) return;
    try {
      errorMessage = null;
      await invoke(SeelenCommand.MediaToggleMute, { deviceId: defaultOutput.id, sessionId: null });
    } catch (error) {
      console.error(error);
      errorMessage = L("静音切换失败", "Mute toggle failed") + `: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  async function openMediaPanel() {
    errorMessage = null;
    try {
      await invoke(SeelenCommand.TriggerWidget, {
        payload: { id: "@seelen/media-popup" as WidgetId },
      });
      await Widget.getCurrent().hide().catch(() => {});
    } catch (error) {
      console.error(error);
      errorMessage = L("无法打开声音与媒体面板", "Failed to open sound & media") + `: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
</script>

{#if defaultOutput}
  <div class="qs-slider-block">
    <div class="qs-slider-head">
      <span>{L("系统音量", "Volume")}</span>
      <button
        type="button"
        class="aevora-icon-button"
        aria-label={L("声音与媒体设备", "Sound & media devices")}
        title={L("声音与媒体设备", "Sound & media devices")}
        onclick={openMediaPanel}
      >
        <Icon iconName="TbChevronRight" />
      </button>
    </div>
    <Slider
      value={outputVolume}
      label={L("系统音量", "System volume")}
      icon="IoVolumeHighOutline"
      muted={defaultOutput.muted}
      mutedIcon="IoVolumeMuteOutline"
      muteLabel={defaultOutput.muted ? L("取消静音", "Unmute") : L("静音", "Mute")}
      onMute={toggleMute}
      onInput={(value) => {
        outputVolume = value;
        errorMessage = null;
        writer.set(defaultOutput.id, value / 100);
      }}
    />
  </div>
{/if}

{#if errorMessage}
  <div class="aevora-error" role="alert">{errorMessage}</div>
{/if}

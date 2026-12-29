<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { onDestroy } from "svelte";
  import Slider from "libs/ui/svelte/popover/Slider.svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";

  interface Props {
    value: number;
    icon: string;
    deviceId: string;
    sessionName?: string;
    sessionId?: string;
    onRightAction?: () => void;
    withPercentage?: boolean;
    mutedIcon?: string;
    muted?: boolean;
  }

  let {
    value,
    icon,
    deviceId,
    sessionName,
    sessionId,
    onRightAction,
    withPercentage = false,
    mutedIcon,
    muted = false,
  }: Props = $props();

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let internalValue = $state(0);

  const targetKey = $derived(JSON.stringify([deviceId, sessionId || null]));
  const writer = createControlWriter(
    100,
    (key, level) => {
      // Capture the device and session at the moment of input. A trailing write
      // must not change its target when the user selects a different device.
      const [targetDevice, targetSession] = JSON.parse(key) as [string, string | null];
      return invoke(SeelenCommand.SetVolumeLevel, { deviceId: targetDevice, sessionId: targetSession, level });
    },
    (key, error) => {
      console.error(error);
      if (key === targetKey) internalValue = value * 100;
    },
  );
  onDestroy(() => writer.flushAndDispose());

  $effect(() => {
    const actual = value * 100;
    if (!writer.isPending(targetKey)) internalValue = actual;
  });

  async function toggleMute() {
    await invoke(SeelenCommand.MediaToggleMute, {
      deviceId,
      sessionId: sessionId || null,
    }).catch(console.error);
  }
</script>

<div class="media-control-volume" title={sessionName}>
  <Slider
    value={internalValue}
    label={sessionName || L("音量", "Volume")}
    icon={icon}
    muted={muted}
    mutedIcon={mutedIcon || icon}
    muteLabel={muted ? L("取消静音", "Unmute") : L("静音", "Mute")}
    onMute={toggleMute}
    showValue={withPercentage}
    onInput={(next) => {
      internalValue = next;
      writer.set(targetKey, next / 100);
    }}
  />
</div>

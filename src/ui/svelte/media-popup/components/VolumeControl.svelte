<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import { onDestroy } from "svelte";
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

  let internalValue = $state(0);

  const targetKey = $derived(JSON.stringify([deviceId, sessionId || null]));
  const writer = createControlWriter(100, (key, level) => {
    // Capture the device and session at the moment of input. A trailing write
    // must not change its target when the user selects a different device.
    const [targetDevice, targetSession] = JSON.parse(key) as [string, string | null];
    return invoke(SeelenCommand.SetVolumeLevel, { deviceId: targetDevice, sessionId: targetSession, level });
  }, (key, error) => {
    console.error(error);
    if (key === targetKey) internalValue = value * 100;
  });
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

<div class="media-control-volume">
  <button data-skin="transparent" onclick={toggleMute} title={sessionName}>
    <Icon iconName={(muted && mutedIcon ? mutedIcon : icon) as any} />
  </button>

  <input
    type="range"
    data-skin="flat"
    value={internalValue}
    min={0}
    max={100}
    step={1}
    oninput={(e) => {
      internalValue = Number(e.currentTarget.value);
      writer.set(targetKey, internalValue / 100);
    }}
  />

  {#if onRightAction}
    <button data-skin="transparent" onclick={onRightAction}>
      <Icon iconName="RiEqualizerLine" />
    </button>
  {/if}
</div>

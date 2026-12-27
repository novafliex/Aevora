<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { outputVolumeIcon } from "libs/ui/utils";
  import { onDestroy } from "svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import type { MediaDevice } from "@seelen-ui/lib/types";

  interface Props {
    output: MediaDevice;
    orientation: string;
  }

  let { output, orientation }: Props = $props();

  // svelte-ignore state_referenced_locally
  let currentVolume = $state(output.volume * 100);
  let isDragging = $state(false);

  const writer = createControlWriter(100,
    (deviceId, level) => invoke(SeelenCommand.SetVolumeLevel, { deviceId, sessionId: null, level }),
    (id, error) => { console.error(error); if (output.id === id) currentVolume = output.volume * 100; },
  );
  onDestroy(() => writer.flushAndDispose());
  $effect(() => {
    const actual = output.volume * 100;
    if (!isDragging && !writer.isPending(output.id)) currentVolume = actual;
  });

  function toggleMute(deviceId: string) {
    invoke(SeelenCommand.MediaToggleMute, { deviceId, sessionId: null }).catch(console.error);
  }
</script>

<div class="volume">
  <Icon
    iconName={outputVolumeIcon(output.muted, output.volume)}
    onclick={() => toggleMute(output.id)}
  />
  <input
    type="range"
    data-skin="flat"
    data-orientation={orientation}
    value={currentVolume}
    onpointerdown={() => (isDragging = true)}
    onpointerup={() => (isDragging = false)}
    onpointercancel={() => (isDragging = false)}
    onblur={() => (isDragging = false)}
    oninput={(e) => {
      currentVolume = Number(e.currentTarget.value);
      writer.set(output.id, currentVolume / 100);
    }}
    min={0}
    max={100}
    step={1}
  />
  <span class="flyout-value-label">{Math.round(currentVolume)}%</span>
</div>

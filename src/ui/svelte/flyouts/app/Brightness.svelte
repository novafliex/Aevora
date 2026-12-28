<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { brightnessIcon } from "libs/ui/utils";
  import { onDestroy } from "svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import type { PhysicalMonitor } from "@seelen-ui/lib/types";

  interface Props {
    monitor: PhysicalMonitor;
    orientation: string;
  }

  let { monitor, orientation }: Props = $props();

  // svelte-ignore state_referenced_locally
  let currentBrightness = $state(monitor.brightness ?? 0);
  let isDragging = $state(false);

  const writer = createControlWriter(100,
    (id, brightness) => invoke(SeelenCommand.SetMonitorBrightness, { id, brightness }),
    (id, error) => { console.error(error); if (monitor.id === id) currentBrightness = monitor.brightness ?? 0; },
  );
  onDestroy(() => writer.flushAndDispose());
  $effect(() => {
    const actual = monitor.brightness ?? 0;
    if (!isDragging && !writer.isPending(monitor.id)) currentBrightness = actual;
  });
</script>

<div class="brightness">
  <Icon iconName={brightnessIcon(currentBrightness)} />
  <input
    type="range"
    data-skin="flat"
    data-orientation={orientation}
    value={currentBrightness}
    onpointerdown={() => (isDragging = true)}
    onpointerup={() => (isDragging = false)}
    onpointercancel={() => (isDragging = false)}
    onblur={() => (isDragging = false)}
    oninput={(e) => {
      currentBrightness = Number(e.currentTarget.value);
      writer.set(monitor.id, currentBrightness);
    }}
    min={0}
    max={100}
  />
  <span class="flyout-value-label">{Math.round(currentBrightness)}%</span>
</div>

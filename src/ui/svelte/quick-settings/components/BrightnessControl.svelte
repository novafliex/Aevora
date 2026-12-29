<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { onDestroy, untrack } from "svelte";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import Slider from "libs/ui/svelte/popover/Slider.svelte";
  import EmptyState from "libs/ui/svelte/popover/EmptyState.svelte";
  import { brightnessIcon } from "libs/ui/utils";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import { state as appState } from "../state.svelte";

  interface Props {
    detail?: boolean;
    onDetail?: () => void;
  }

  let { detail = false, onDetail }: Props = $props();

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const supported = $derived(
    appState.monitors.filter(
      (monitor) =>
        typeof monitor.brightness === "number" &&
        Number.isFinite(monitor.brightness) &&
        monitor.brightness >= 0 &&
        monitor.brightness <= 100,
    ),
  );
  const compactMonitor = $derived(supported.find((monitor) => monitor.isPrimary) ?? supported[0]);

  let localValues = $state<Record<string, number>>({});
  let errorMessage = $state<string | null>(null);

  const writer = createControlWriter(
    120,
    (id, brightness) => invoke(SeelenCommand.SetMonitorBrightness, { id, brightness }),
    (id, error) => {
      console.error(error);
      const actual = supported.find((monitor) => monitor.id === id)?.brightness;
      if (actual !== null && actual !== undefined) localValues = { ...localValues, [id]: actual };
      errorMessage = L(
        `亮度调节失败（${error instanceof Error ? error.message : String(error)}）。该显示器可能不支持 DDC/CI 或硬件控制。`,
        `Brightness failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    },
  );
  onDestroy(() => writer.flushAndDispose());

  $effect(() => {
    const next: Record<string, number> = {};
    for (const monitor of supported) {
      const actual = monitor.brightness ?? 0;
      next[monitor.id] = writer.isPending(monitor.id)
        ? untrack(() => localValues[monitor.id] ?? actual)
        : actual;
    }
    localValues = next;
  });

  function onInput(id: string, value: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    if (!Number.isFinite(clamped)) return;
    localValues = { ...localValues, [id]: clamped };
    errorMessage = null;
    writer.set(id, clamped);
  }

  function openDisplaySettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:display" }).catch(console.error);
  }
</script>

{#if detail}
  {#if supported.length === 0}
    <EmptyState
      icon="TbBrightnessDown"
      title={L("不支持硬件亮度调节", "Hardware brightness unavailable")}
      description={L(
        "当前显示器未提供 DDC/CI 亮度控制。可在 Windows 显示设置中调整软件亮度或夜间模式。",
        "The current display does not expose DDC/CI brightness. Use Windows display settings for software brightness or night light.",
      )}
    />
    <button type="button" class="aevora-button" onclick={openDisplaySettings}>
      <Icon iconName="TbDeviceDesktop" />
      {L("打开显示设置", "Open display settings")}
    </button>
  {:else}
    <div class="aevora-panel-stack qs-detail-list">
      {#each supported as monitor (monitor.id)}
        <div class="qs-detail-row">
          <span class="aevora-list-title qs-detail-name" title={monitor.name}>{monitor.name || L("显示器", "Display")}</span>
          <Slider
            value={localValues[monitor.id] ?? monitor.brightness ?? 0}
            label={`${L("显示亮度", "Brightness")} ${monitor.name || ""}`}
            icon={brightnessIcon(localValues[monitor.id] ?? monitor.brightness ?? 0)}
            onInput={(value) => onInput(monitor.id, value)}
          />
        </div>
      {/each}
      <button type="button" class="aevora-link qs-detail-link" onclick={openDisplaySettings}>
        {L("更多显示设置", "More display settings")}
      </button>
    </div>
  {/if}
{:else if compactMonitor}
  <div class="qs-slider-block">
    <div class="qs-slider-head">
      <span>{L("显示亮度", "Brightness")}</span>
      {#if onDetail}
        <button
          type="button"
          class="aevora-icon-button"
          aria-label={L("选择显示器亮度", "Choose display brightness")}
          title={L("选择显示器亮度", "Choose display brightness")}
          onclick={onDetail}
        >
          <Icon iconName="TbChevronRight" />
        </button>
      {/if}
    </div>
    <Slider
      value={localValues[compactMonitor.id] ?? compactMonitor.brightness ?? 0}
      label={L("显示亮度", "Brightness")}
      icon={brightnessIcon(localValues[compactMonitor.id] ?? compactMonitor.brightness ?? 0)}
      onInput={(value) => onInput(compactMonitor.id, value)}
    />
  </div>
{:else}
  <div class="qs-slider-block">
    <div class="qs-slider-head">
      <span>{L("显示亮度", "Brightness")}</span>
      {#if onDetail}
        <button
          type="button"
          class="aevora-icon-button"
          aria-label={L("查看显示器亮度", "Show display brightness")}
          title={L("查看显示器亮度", "Show display brightness")}
          onclick={onDetail}
        >
          <Icon iconName="TbChevronRight" />
        </button>
      {/if}
    </div>
    <button type="button" class="qs-unsupported-row" onclick={onDetail}>
      <Icon iconName="TbBrightnessDown" />
      <span>{L("当前显示器不支持硬件亮度调节", "Hardware brightness is not supported")}</span>
    </button>
  </div>
{/if}

{#if errorMessage}
  <div class="aevora-error" role="alert">{errorMessage}</div>
{/if}

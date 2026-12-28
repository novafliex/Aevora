<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { state as appState } from "../state.svelte";
  import { brightnessIcon } from "libs/ui/utils";
  import { onDestroy, untrack } from "svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import { t } from "../i18n";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const supported = $derived(
    appState.monitors.filter((monitor) => typeof monitor.brightness === "number" && Number.isFinite(monitor.brightness) && monitor.brightness >= 0 && monitor.brightness <= 100),
  );

  let localValues = $state<Record<string, number>>({});
  let errorMessage = $state<string | null>(null);

  const writer = createControlWriter(120,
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

  function onInput(id: string, raw: string) {
    const value = Math.max(0, Math.min(100, Number(raw)));
    if (!Number.isFinite(value)) return;
    localValues = { ...localValues, [id]: value };
    errorMessage = null;
    writer.set(id, value);
  }

  function openDisplaySettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:display" }).catch(console.error);
  }
</script>

<span class="quick-settings-label">{$t("brightness")}</span>

{#if supported.length === 0}
  <div class="quick-settings-item qs-brightness-unsupported">
    <Icon iconName="TbBrightnessDown" />
    <span class="qs-muted">
      {L("当前显示器不支持硬件亮度调节（DDC/CI）", "Hardware brightness is not supported")}
    </span>
    <button data-skin="transparent" onclick={openDisplaySettings} title={L("打开显示设置", "Display settings")}>
      <Icon iconName="MdSettings" />
    </button>
  </div>
{:else}
  {#each supported as monitor (monitor.id)}
    <div class="qs-brightness-monitor">
      <span class="qs-brightness-name" title={monitor.name}>{monitor.name || L("显示器", "Display")}</span>
      <span class="qs-brightness-value">{Math.round(localValues[monitor.id] ?? monitor.brightness ?? 0)}%</span>
    </div>
    <div class="quick-settings-item">
      <button data-skin="transparent" tabindex="-1" aria-hidden="true">
        <Icon iconName={brightnessIcon(localValues[monitor.id] ?? monitor.brightness ?? 0)} />
      </button>
      <input
        type="range"
        data-skin="flat"
        value={localValues[monitor.id] ?? monitor.brightness ?? 0}
        oninput={(e) => onInput(monitor.id, e.currentTarget.value)}
        min={0}
        max={100}
        step={1}
        aria-label={`${$t("brightness")} ${monitor.name || ""}`}
      />
      <span class="quick-settings-percentage">{Math.round(localValues[monitor.id] ?? monitor.brightness ?? 0)}%</span>
    </div>
  {/each}
{/if}

{#if errorMessage}
  <div class="qs-error" role="alert">{errorMessage}</div>
{/if}

<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import type { IconName } from "libs/ui/icons";
  import { state as appState } from "../state.svelte";
  import { t } from "../i18n";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const batteries = $derived(appState.batteries || []);
  const average = $derived.by(() => {
    if (!batteries.length) return null;
    return batteries.reduce((total, battery) => total + battery.percentage, 0) / batteries.length;
  });

  function batteryIcon(percent: number | null): IconName {
    if (percent === null) return "TbPlugConnected";
    if (percent > 90) return "PiBatteryFullFill";
    if (percent > 66) return "PiBatteryHighFill";
    if (percent > 33) return "PiBatteryMediumFill";
    if (percent > 5) return "PiBatteryLowFill";
    return "PiBatteryWarning";
  }

  function batteryStateLabel(raw: string): string {
    switch ((raw || "").toLowerCase()) {
      case "charging":
        return L("充电中", "Charging");
      case "discharging":
        return L("放电中", "Discharging");
      case "full":
        return L("已充满", "Full");
      case "empty":
        return L("电量耗尽", "Empty");
      default:
        return raw || "—";
    }
  }

  function powerModeLabel(mode: string): string {
    switch (mode) {
      case "BatterySaver":
        return L("节能模式", "Battery saver");
      case "BetterBattery":
        return L("更长续航", "Better battery");
      case "Balanced":
        return L("平衡", "Balanced");
      case "HighPerformance":
        return L("高性能", "High performance");
      case "MaxPerformance":
        return L("最佳性能", "Best performance");
      case "GameMode":
        return L("游戏模式", "Game mode");
      case "MixedReality":
        return L("混合现实", "Mixed reality");
      default:
        return mode || $t("unknown");
    }
  }

  function openPowerSettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:powersleep" }).catch(console.error);
  }
</script>

<div class="qs-power-card">
  <div class="qs-power-head">
    <span class="quick-settings-label">{$t("power")}</span>
    <button data-skin="transparent" onclick={openPowerSettings} title={L("打开 Windows 电源与电池设置", "Open Windows power & battery settings")}>
      <Icon iconName="MdSettings" />
    </button>
  </div>

  {#if batteries.length === 0}
    <div class="qs-power-row">
      <Icon iconName="TbPlugConnected" />
      <span class="qs-power-main">{L("未检测到电池", "No battery detected")}</span>
      <span class="qs-muted">{L("接通电源", "AC power")}</span>
    </div>
  {:else}
    <div class="qs-power-row">
      <Icon iconName={batteryIcon(average)} />
      <span class="qs-power-main">{Math.round(average ?? 0)}%</span>
      <span class="qs-muted">{batteries.length === 1 ? batteryStateLabel(batteries[0]!.state) : `${batteries.length} ${L("块电池", "batteries")}`}</span>
    </div>
    {#if batteries.length > 1}
      {#each batteries as battery, index (index)}
        <div class="qs-battery-line">
          <span>{battery.model || `${L("电池", "Battery")} ${index + 1}`}</span>
          <span>{Math.round(battery.percentage)}% · {batteryStateLabel(battery.state)}</span>
        </div>
      {/each}
    {/if}
  {/if}

  <div class="qs-power-row qs-power-mode">
    <Icon iconName="PiLightningFill" />
    <span class="qs-power-main">{powerModeLabel(String(appState.powerMode || ""))}</span>
    <span class="qs-muted">{L("当前电源模式", "Power mode")}</span>
  </div>
</div>

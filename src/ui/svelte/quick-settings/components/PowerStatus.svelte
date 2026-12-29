<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import type { IconName } from "libs/ui/icons";
  import { state as appState } from "../state.svelte";

  interface Props {
    detail?: boolean;
    onDetail?: () => void;
  }

  let { detail = false, onDetail }: Props = $props();

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const batteries = $derived(appState.batteries || []);
  const average = $derived.by(() => {
    if (!batteries.length) return null;
    return batteries.reduce((total, battery) => total + battery.percentage, 0) / batteries.length;
  });
  const charging = $derived(batteries.some((battery) => battery.state.toLowerCase() === "charging"));

  function batteryIcon(percent: number | null): IconName {
    if (percent === null) return "TbPlugConnected";
    if (charging) return "PiBatteryChargingFill";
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
        return L("放电中", "On battery");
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
        return mode || L("未知", "Unknown");
    }
  }

  const compactSubtitle = $derived.by(() => {
    const mode = powerModeLabel(String(appState.powerMode || ""));
    if (!batteries.length) return `${L("接通电源", "AC power")} · ${mode}`;
    if (batteries.length > 1) return `${batteries.length} ${L("块电池", "batteries")} · ${mode}`;
    return `${batteryStateLabel(batteries[0]!.state)} · ${mode}`;
  });

  function openPowerSettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:powersleep" }).catch(console.error);
  }
</script>

{#if detail}
  <div class="aevora-panel-stack qs-detail-list">
    {#if batteries.length === 0}
      <div class="aevora-list-row qs-static-row">
        <span class="aevora-list-icon"><Icon iconName="TbPlugConnected" /></span>
        <span class="aevora-list-text">
          <span class="aevora-list-title">{L("未检测到电池", "No battery detected")}</span>
          <span class="aevora-list-subtitle">{L("设备当前由交流电源供电。", "This device is running on AC power.")}</span>
        </span>
      </div>
    {:else}
      {#each batteries as battery, index (index)}
        <div class="aevora-list-row qs-static-row">
          <span class="aevora-list-icon" data-active={charging}>
            <Icon iconName={batteryIcon(battery.percentage)} />
          </span>
          <span class="aevora-list-text">
            <span class="aevora-list-title">
              {battery.model || `${L("电池", "Battery")} ${index + 1}`}
            </span>
            <span class="aevora-list-subtitle">{batteryStateLabel(battery.state)}</span>
          </span>
          <span class="aevora-list-trailing">{Math.round(battery.percentage)}%</span>
        </div>
      {/each}
    {/if}

    <hr class="aevora-hairline" />

    <div class="aevora-list-row qs-static-row">
      <span class="aevora-list-icon"><Icon iconName="PiLightningFill" /></span>
      <span class="aevora-list-text">
        <span class="aevora-list-title">{powerModeLabel(String(appState.powerMode || ""))}</span>
        <span class="aevora-list-subtitle">
          {L("当前 Windows 有效电源模式（只读）", "Current effective Windows power mode (read-only)")}
        </span>
      </span>
    </div>

    <p class="qs-detail-note">
      {L(
        "Windows 未向第三方应用开放直接切换电源模式的稳定接口。请使用系统设置选择电源模式；Aevora 只显示实际生效的状态。",
        "Windows does not expose a stable API for third-party apps to change the effective power mode. Use Windows Settings to choose it; Aevora only shows the real active state.",
      )}
    </p>
    <button type="button" class="aevora-button" onclick={openPowerSettings}>
      <Icon iconName="MdSettings" />
      {L("打开电源与电池设置", "Open power & battery settings")}
    </button>
  </div>
{:else}
  <button type="button" class="aevora-card qs-battery-row" data-active={charging} onclick={onDetail}>
    <span class="qs-battery-icon" data-active={charging}>
      <Icon iconName={batteryIcon(average)} />
    </span>
    <span class="qs-primary-text">
      <strong>{average === null ? L("接通电源", "AC power") : `${Math.round(average)}%`}</strong>
      <small>{compactSubtitle}</small>
    </span>
    <Icon iconName="TbChevronRight" />
  </button>
{/if}

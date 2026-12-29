<script lang="ts">
  import { globalState } from "./state.svelte";
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import { RadioDeviceKind } from "@seelen-ui/lib/types";
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import Toggle from "libs/ui/svelte/popover/Toggle.svelte";
  import { t } from "./i18n";
  import WlanEntry from "./components/WlanEntry.svelte";
  import HotspotEntry from "./components/HotspotEntry.svelte";
  import HotspotView from "./components/HotspotView.svelte";
  import AdapterEntry from "./components/AdapterEntry.svelte";

  import { groupNetworks } from "./networkGroups.ts";

  const { connected, known, unknown, hidden } = $derived(groupNetworks(globalState.wlanBssEntries));
  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const wifiRadio = $derived(globalState.wifiRadio);

  let adaptersExpanded = $state(false);
  let togglingWifi = $state(false);
  let wifiError = $state<string | null>(null);

  function openNetworkSettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:network" }).catch(console.error);
  }

  async function toggleWifiRadio() {
    if (!wifiRadio || togglingWifi) return;
    togglingWifi = true;
    wifiError = null;
    try {
      await invoke(SeelenCommand.SetRadioState, {
        kind: RadioDeviceKind.WiFi,
        enabled: !wifiRadio.isEnabled,
      });
    } catch (error) {
      console.error(error);
      wifiError = error instanceof Error ? error.message : String(error);
    } finally {
      togglingWifi = false;
    }
  }

  $effect(() => {
    Widget.getCurrent().ready();
  });
</script>

<div class="slu-std-popover network-popup aevora-panel-stack">
  {#if globalState.view === "hotspot"}
    <HotspotView onBack={() => (globalState.view = "main")} />
  {:else}
    <header class="aevora-panel-header">
      <h2 class="aevora-panel-title">{L("网络", "Network")}</h2>
      <button
        type="button"
        class="aevora-icon-button"
        aria-label={$t("more")}
        title={$t("more")}
        onclick={openNetworkSettings}
      >
        <Icon iconName="MdSettings" />
      </button>
    </header>
    {#if wifiError}
      <div class="aevora-error" role="alert">{wifiError}</div>
    {/if}
    {#if globalState.ethernetAdapters.length > 0}
      <div class="network-section">
        <div class="network-section-title">
          <span>{$t("adapter.title")}</span>
          {#if globalState.ethernetAdapters.length > 1}
            <button
              class="network-section-toggle"
              class:expanded={adaptersExpanded}
              data-skin="transparent"
              title={adaptersExpanded ? $t("adapter.show_less") : $t("adapter.show_all")}
              onclick={() => (adaptersExpanded = !adaptersExpanded)}
            >
              <Icon iconName="IoChevronDown" />
            </button>
          {/if}
        </div>
        <div class="network-section-entries">
          <!-- sorted with the default route first, so collapsed shows the one in use -->
          {#each adaptersExpanded ? globalState.ethernetAdapters : globalState.ethernetAdapters.slice(0, 1) as adapter (adapter.name)}
            <AdapterEntry {adapter} />
          {/each}
        </div>
      </div>
    {/if}

    {#if !wifiRadio}
      <!-- on wired-only machines a missing Wi-Fi adapter is expected, not worth a notice -->
      {#if globalState.ethernetAdapters.length === 0}
        <div class="network-no-adapter">
          {$t("no_adapter")}
        </div>
      {/if}
    {:else}
      <div class="network-radio-control aevora-card">
        <span class="aevora-list-icon" data-active={wifiRadio.isEnabled}>
          <Icon iconName="FaWifi" />
        </span>
        <span class="aevora-list-text">
          <span class="aevora-list-title">Wi-Fi</span>
          <span class="aevora-list-subtitle">
            {wifiRadio.isEnabled ? L("已开启", "On") : L("已关闭", "Off")}
          </span>
        </span>
        <Toggle
          checked={wifiRadio.isEnabled}
          label="Wi-Fi"
          disabled={togglingWifi}
          onchange={() => void toggleWifiRadio()}
        />
      </div>
      {#if globalState.hotspot}
        <div class="network-section">
          <div class="network-section-title">{$t("hotspot.title")}</div>
          <div class="network-section-entries">
            <HotspotEntry />
          </div>
        </div>
      {/if}
    {/if}

    {#if wifiRadio?.isEnabled}
      {#if connected}
        <div class="network-section">
          <div class="network-section-title">{$t("connected")}</div>
          <div class="network-section-entries">
            <WlanEntry group={connected} />
          </div>
        </div>
      {/if}

      {#if known.length > 0}
        <div class="network-section">
          <div class="network-section-title">{$t("saved")}</div>
          <div class="network-section-entries">
            {#each known as group (group[0].ssid)}
              <WlanEntry {group} />
            {/each}
          </div>
        </div>
      {/if}

      <div class="network-section">
        <div class="network-section-title">
          <span>{$t("available")}</span>
          {#if globalState.isScanning}
            <div class="network-scanning">
              <Icon iconName="TbRefresh" />
            </div>
          {/if}
        </div>
        <div class="network-section-entries">
          {#if unknown.length === 0 && hidden.length === 0}
            <div class="network-empty">{$t("not_found")}</div>
          {:else}
            {#each unknown as group (group[0].ssid)}
              <WlanEntry {group} />
            {/each}
            {#if hidden.length > 0}
              <WlanEntry group={hidden} />
            {/if}
          {/if}
        </div>
      </div>
    {/if}

    <!-- always reachable: it is the only way forward when Wi-Fi is off or missing -->
    <div class="network-footer">
      <button type="button" class="aevora-link" onclick={openNetworkSettings}>
        {$t("more")}
      </button>
    </div>
  {/if}
</div>

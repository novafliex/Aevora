<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { HotspotState, type RadioDevice, RadioDeviceKind } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { state as appState } from "../state.svelte";
  import type { IconName } from "libs/ui/icons";
  import { t } from "../i18n";

  const hdrMonitors = $derived(appState.monitors.filter((m) => m.hdr !== null && m.hdr !== undefined));
  const hdrEnabled = $derived(hdrMonitors.length > 0 && hdrMonitors.every((m) => m.hdr));

  let pending = $state<string | null>(null);
  let errorMessage = $state<string | null>(null);

  async function run(key: string, action: () => Promise<unknown>) {
    if (pending) return;
    pending = key;
    errorMessage = null;
    try {
      await action();
    } catch (error) {
      console.error(error);
      errorMessage = error instanceof Error ? error.message : String(error);
    } finally {
      pending = null;
    }
  }

  function getRadioIcon(kind: RadioDeviceKind): IconName {
    switch (kind) {
      case RadioDeviceKind.WiFi:
        return "IoWifiSharp";
      case RadioDeviceKind.Bluetooth:
        return "IoBluetooth";
      case RadioDeviceKind.MobileBroadband:
        return "IoPhonePortraitSharp";
      case RadioDeviceKind.FM:
        return "IoRadio";
      case RadioDeviceKind.Other:
        return "IoRadioButtonOnSharp";
    }
  }

  function getRadioLabel(kind: RadioDeviceKind): string {
    switch (kind) {
      case "WiFi":
        return "Wi-Fi";
      case "Bluetooth":
        return "Bluetooth";
      case "MobileBroadband":
        return $t("mobile_broadband");
      case "FM":
        return $t("fm_radio");
      default:
        return $t("unknown");
    }
  }

  function toggleRadio(radio: RadioDevice) {
    void run(`radio:${radio.id}`, () =>
      invoke(SeelenCommand.SetRadioState, {
        kind: radio.kind,
        enabled: !radio.isEnabled,
      }),
    );
  }

  function toggleHotspot() {
    if (!appState.hotspot) return;
    void run("hotspot", () =>
      invoke(SeelenCommand.SetNetworkHotspotState, {
        enabled: appState.hotspot!.state !== HotspotState.on,
      }),
    );
  }

  function toggleHdr() {
    const newState = !hdrEnabled;
    void run("hdr", () =>
      Promise.all(
        hdrMonitors.map((monitor) =>
          invoke(SeelenCommand.SetMonitorHdr, { id: monitor.id, state: newState }),
        ),
      ),
    );
  }

  function toggleDarkMode() {
    void run("dark", () =>
      invoke(SeelenCommand.SystemSetDarkMode, { enabled: !appState.darkMode }),
    );
  }
</script>

<div class="radio-buttons-container">
  {#each appState.radios as radio (radio.id)}
    <button
      class="radio-button"
      data-skin={radio.isEnabled ? "solid" : "default"}
      onclick={() => toggleRadio(radio)}
      disabled={pending !== null}
      title={`${radio.name} - ${radio.isEnabled ? $t("enabled") : $t("disabled")}`}
    >
      <Icon iconName={getRadioIcon(radio.kind)} />
      <span class="radio-button-label">{getRadioLabel(radio.kind)}</span>
    </button>
  {/each}

  {#if appState.hotspot}
    <button
      class="radio-button"
      data-skin={appState.hotspot.state === HotspotState.on ? "solid" : "default"}
      disabled={appState.hotspot.state === HotspotState.inTransition || pending !== null}
      onclick={toggleHotspot}
      title={`${$t("hotspot")} - ${appState.hotspot.state === HotspotState.on ? $t("enabled") : $t("disabled")}`}
    >
      <Icon iconName="MdWifiTethering" />
      <span class="radio-button-label">{$t("hotspot")}</span>
    </button>
  {/if}

  {#if hdrMonitors.length > 0}
    <button
      class="radio-button"
      data-skin={hdrEnabled ? "solid" : "default"}
      onclick={toggleHdr}
      disabled={pending !== null}
      title={`${$t("hdr")} - ${hdrEnabled ? $t("enabled") : $t("disabled")}`}
    >
      <Icon iconName="TbHdr" />
      <span class="radio-button-label">{$t("hdr")}</span>
    </button>
  {/if}

  <button
    class="radio-button"
    data-skin={appState.darkMode ? "solid" : "default"}
    onclick={toggleDarkMode}
    disabled={pending !== null}
  >
    <Icon iconName={appState.darkMode ? "IoMoon" : "IoSunny"} />
    <span class="radio-button-label">{appState.darkMode ? $t("dark_mode") : $t("light_mode")}</span>
  </button>
</div>

{#if errorMessage}
  <div class="qs-error" role="alert">{errorMessage}</div>
{/if}

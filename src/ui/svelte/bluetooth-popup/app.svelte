<script lang="ts">
  import { globalState } from "./state.svelte";
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { RadioDeviceKind } from "@seelen-ui/lib/types";
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import Toggle from "libs/ui/svelte/popover/Toggle.svelte";
  import { t } from "./i18n";
  import BluetoothDevice from "./components/BluetoothDevice.svelte";
  import { Widget } from "@seelen-ui/lib";
  import { dedupeBluetoothDevices } from "libs/ui/svelte/utils/bluetoothIcons.ts";

  const uniqueDevices = $derived(dedupeBluetoothDevices(globalState.devices));

  const connectedDevices = $derived(uniqueDevices.filter((d) => d.paired && d.connected));
  const pairedDevices = $derived(uniqueDevices.filter((d) => d.paired && !d.connected));
  const availableDevices = $derived(uniqueDevices.filter((d) => !d.paired));

  const bluetoothRadio = $derived(globalState.bluetoothRadio);
  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let toggleError = $state<string | null>(null);
  let toggling = $state(false);

  function openBluetoothSettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:bluetooth" }).catch((error) => {
      toggleError = `${L("无法打开 Windows 蓝牙设置", "Failed to open Bluetooth settings")}: ${error instanceof Error ? error.message : String(error)}`;
    });
  }

  async function toggleBluetoothRadio() {
    if (!bluetoothRadio || toggling) return;
    toggling = true;
    toggleError = null;
    try {
      await invoke(SeelenCommand.SetRadioState, {
        kind: RadioDeviceKind.Bluetooth,
        enabled: !bluetoothRadio.isEnabled,
      });
    } catch (error) {
      console.error(error);
      toggleError = `${L("蓝牙开关失败", "Bluetooth toggle failed")}: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      toggling = false;
    }
  }

  $effect(() => {
    Widget.getCurrent().ready();
  });
</script>

<div class="slu-std-popover bluetooth-popup aevora-panel-stack">
  <header class="aevora-panel-header">
    <h2 class="aevora-panel-title">{L("蓝牙", "Bluetooth")}</h2>
    <button
      type="button"
      class="aevora-icon-button"
      aria-label={L("更多蓝牙设置", "More Bluetooth settings")}
      title={L("更多蓝牙设置", "More Bluetooth settings")}
      onclick={openBluetoothSettings}
    >
      <Icon iconName="MdSettings" />
    </button>
  </header>
  {#if !bluetoothRadio}
    <div class="bluetooth-no-adapter">
      {$t("no_adapter")}
    </div>
  {:else}
    <div class="bluetooth-radio-control aevora-card">
      <span class="aevora-list-icon" data-active={bluetoothRadio.isEnabled}>
        <Icon iconName="IoBluetooth" />
      </span>
      <span class="aevora-list-text">
        <span class="aevora-list-title">Bluetooth</span>
        <span class="aevora-list-subtitle">
          {bluetoothRadio.isEnabled ? L("已开启", "On") : L("已关闭", "Off")}
        </span>
      </span>
      <Toggle
        checked={bluetoothRadio.isEnabled}
        label="Bluetooth"
        disabled={toggling}
        onchange={() => void toggleBluetoothRadio()}
      />
    </div>

  {#if toggleError}
    <div class="bt-device-error" role="alert">{toggleError}</div>
  {/if}

  {#if bluetoothRadio?.isEnabled}
    {#if connectedDevices.length > 0}
      <div class="bt-list">
        <div class="bt-list-title">{$t("connected")}</div>
        <div class="bt-list-devices">
          {#each connectedDevices as device (device.id)}
            <BluetoothDevice {device} />
          {/each}
        </div>
      </div>
    {/if}

    {#if pairedDevices.length > 0}
      <div class="bt-list">
        <div class="bt-list-title">{$t("paired")}</div>
        <div class="bt-list-devices">
          {#each pairedDevices as device (device.id)}
            <BluetoothDevice {device} />
          {/each}
        </div>
      </div>
    {/if}

    <div class="bt-list">
      <div class="bt-list-title">
        <span>{$t("available")}</span>
        {#if globalState.isScanning}
          <div class="bluetooth-scanning">
            <Icon iconName="TbRefresh" />
          </div>
        {/if}
      </div>
      <div class="bt-list-devices">
        {#if availableDevices.length > 0}
          {#each availableDevices as device (device.id)}
            <BluetoothDevice {device} />
          {/each}
        {:else}
          <div class="bluetooth-empty">{$t("not_found")}</div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- Always reachable: fallback to Windows Bluetooth settings, including when the radio
       cannot be controlled by the OS API or a pairing flow needs system UI. -->
  <div class="bluetooth-footer">
    <button type="button" class="aevora-link" onclick={openBluetoothSettings}>
      {$t("more")}
    </button>
  </div>
{/if}
</div>

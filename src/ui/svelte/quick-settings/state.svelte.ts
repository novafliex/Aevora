import { invoke, SeelenCommand, SeelenEvent, Settings, subscribe, Widget } from "@seelen-ui/lib";
import {
  AdapterStatus,
  NotificationsMode,
  RadioDeviceKind,
  type BluetoothDevice,
  type Hotspot,
  type MediaDevice,
  type NetworkAdapter,
  type PhysicalMonitor,
  type RadioDevice,
  type WlanBssEntry,
} from "@seelen-ui/lib/types";
import { lazyRune } from "libs/ui/svelte/utils";
import { locale } from "./i18n/index.ts";

const settings = lazyRune(() => Settings.getAsync());
Settings.onChange((s) => (settings.value = s));
await settings.init();

$effect.root(() => {
  $effect(() => {
    locale.set(settings.value.language);
  });
});

const widget = Widget.getCurrent();

// Initialize lazy signals
const mediaDevices = lazyRune(async () => {
  const [inputs, outputs] = await invoke(SeelenCommand.GetMediaDevices);
  return { inputs, outputs };
});
subscribe(SeelenEvent.MediaDevices, ({ payload: [inputs, outputs] }) => {
  mediaDevices.value = { inputs, outputs };
});

const radios = lazyRune(() => invoke(SeelenCommand.GetRadios));
subscribe(SeelenEvent.RadiosChanged, radios.setByPayload);

const hotspot = lazyRune(() => invoke(SeelenCommand.GetNetworkHotspot));
subscribe(SeelenEvent.NetworkHotspotChanged, hotspot.setByPayload);

const monitors = lazyRune(() => invoke(SeelenCommand.SystemGetMonitors));
subscribe(SeelenEvent.SystemMonitorsChanged, monitors.setByPayload);

const darkMode = lazyRune(() => invoke(SeelenCommand.SystemGetDarkMode));
subscribe(SeelenEvent.DarkModeChanged, darkMode.setByPayload);

const batteries = lazyRune(() => invoke(SeelenCommand.GetBatteries));
subscribe(SeelenEvent.BatteriesStatus, batteries.setByPayload);

const powerMode = lazyRune(() => invoke(SeelenCommand.GetPowerMode));
subscribe(SeelenEvent.PowerMode, powerMode.setByPayload);

const adapters = lazyRune(() => invoke(SeelenCommand.GetNetworkAdapters));
subscribe(SeelenEvent.NetworkAdapters, adapters.setByPayload);

const online = lazyRune(() => invoke(SeelenCommand.GetNetworkInternetConnection));
subscribe(SeelenEvent.NetworkInternetConnection, online.setByPayload);

const bluetoothDevices = lazyRune(() => invoke(SeelenCommand.GetBluetoothDevices));
subscribe(SeelenEvent.BluetoothDevicesChanged, bluetoothDevices.setByPayload);

const notificationsMode = lazyRune(() => invoke(SeelenCommand.GetNotificationsMode));
subscribe(SeelenEvent.NotificationsModeChanged, notificationsMode.setByPayload);

let wlanBssEntries = $state<WlanBssEntry[]>([]);
subscribe(SeelenEvent.NetworkWlanScanned, ({ payload }) => {
  wlanBssEntries = payload;
});

await Promise.all([
  mediaDevices.init(),
  radios.init(),
  hotspot.init(),
  monitors.init(),
  darkMode.init(),
  batteries.init(),
  powerMode.init(),
  adapters.init(),
  online.init(),
  bluetoothDevices.init(),
  notificationsMode.init(),
]);

let visible = $state(widget.visible);
widget.onVisibilityChange((next) => {
  visible = next;
});

const wifiRadio = $derived(radios.value.find((radio) => radio.kind === RadioDeviceKind.WiFi));
const bluetoothRadio = $derived(radios.value.find((radio) => radio.kind === RadioDeviceKind.Bluetooth));
const wifiEnabled = $derived(wifiRadio?.isEnabled ?? false);

// Only discover the connected SSID while this panel is actually visible, and only once per
// visibility/radio change. No background timer is kept alive after the popup hides.
$effect.root(() => {
  $effect(() => {
    if (!visible || !wifiEnabled) return;
    void invoke(SeelenCommand.WlanScan).catch((error) => console.error("Wi-Fi scan failed", error));
  });
});

const connectedWifi = $derived(
  wlanBssEntries.find((entry) => entry.connected && entry.ssid)?.ssid ?? null,
);
const connectedBluetooth = $derived(
  bluetoothDevices.value.find((device) => device.connected && device.paired) ?? null,
);
const ethernetAdapters = $derived(
  adapters.value
    .filter((adapter) => adapter.status === AdapterStatus.up && adapter.type !== "IEEE80211")
    .toSorted((a, b) => Number(b.isDefault) - Number(a.isDefault)),
);

class State {
  get mediaInputs(): MediaDevice[] {
    return mediaDevices.value.inputs;
  }
  get mediaOutputs(): MediaDevice[] {
    return mediaDevices.value.outputs;
  }
  get radios(): RadioDevice[] {
    return radios.value;
  }
  get hotspot(): Hotspot | null {
    return hotspot.value;
  }
  get monitors(): PhysicalMonitor[] {
    return monitors.value;
  }
  get darkMode(): boolean {
    return darkMode.value;
  }
  get batteries() {
    return batteries.value;
  }
  get powerMode() {
    return powerMode.value;
  }
  get wifiRadio(): RadioDevice | undefined {
    return wifiRadio;
  }
  get bluetoothRadio(): RadioDevice | undefined {
    return bluetoothRadio;
  }
  get wifiEnabled(): boolean {
    return wifiEnabled;
  }
  get connectedWifi(): string | null {
    return connectedWifi;
  }
  get connectedBluetooth(): BluetoothDevice | null {
    return connectedBluetooth;
  }
  get bluetoothDevices(): BluetoothDevice[] {
    return bluetoothDevices.value;
  }
  get adapters(): NetworkAdapter[] {
    return adapters.value;
  }
  get ethernetAdapters(): NetworkAdapter[] {
    return ethernetAdapters;
  }
  get online(): boolean {
    return online.value;
  }
  get dndActive(): boolean {
    return notificationsMode.value !== NotificationsMode.All;
  }
  get notificationsMode(): NotificationsMode {
    return notificationsMode.value;
  }
  get visible(): boolean {
    return visible;
  }
  refreshWifi(): void {
    if (!visible || !wifiEnabled) return;
    void invoke(SeelenCommand.WlanScan).catch((error) => console.error("Wi-Fi scan failed", error));
  }
}

export const state = new State();

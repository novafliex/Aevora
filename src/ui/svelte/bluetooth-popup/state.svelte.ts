import { invoke, SeelenCommand, SeelenEvent, Settings, subscribe, Widget } from "@seelen-ui/lib";
import { RadioDeviceKind } from "@seelen-ui/lib/types";
import { locale } from "./i18n/index.ts";
import { lazyRune } from "libs/ui/svelte/utils/LazyRune.svelte.ts";

let widget = Widget.getCurrent();

const settings = lazyRune(() => Settings.getAsync());
Settings.onChange((s) => (settings.value = s));
await settings.init();

const isDevtoolsEnabled = $derived(settings.value.devTools);

$effect.root(() => {
  $effect(() => {
    locale.set(settings.value.language);
  });
});

let devices = lazyRune(() => invoke(SeelenCommand.GetBluetoothDevices));
subscribe(SeelenEvent.BluetoothDevicesChanged, devices.setByPayload);

let radios = lazyRune(() => invoke(SeelenCommand.GetRadios));
subscribe(SeelenEvent.RadiosChanged, radios.setByPayload);

await Promise.all([devices.init(), radios.init()]);

export enum BluetoothOperation {
  Connecting = "connecting",
  Disconnecting = "disconnecting",
  Pairing = "pairing",
  Unpairing = "unpairing",
}

let isScanning = $state(false);
let selectedDeviceId = $state<string | null>(null);
let loadingDeviceId = $state<string | null>(null);
let loadingOperation = $state<BluetoothOperation | null>(null);

let scanGeneration = 0;

async function startScan() {
  if (isScanning) return;
  const generation = ++scanGeneration;
  isScanning = true;
  try {
    await invoke(SeelenCommand.StartBluetoothScanning);
    if (generation !== scanGeneration) {
      // The panel closed while the scan request was in flight.
      await invoke(SeelenCommand.StopBluetoothScanning).catch(() => {});
      isScanning = false;
    }
  } catch (error) {
    console.error("Failed to start Bluetooth scanning", error);
    isScanning = false;
  }
}

async function stopScan() {
  scanGeneration += 1;
  selectedDeviceId = null;
  if (!isScanning) return;
  try {
    await invoke(SeelenCommand.StopBluetoothScanning);
  } catch (error) {
    console.error("Failed to stop Bluetooth scanning", error);
  } finally {
    isScanning = false;
  }
}

widget.window.onFocusChanged((e) => {
  if (e.payload) void startScan();
  else void stopScan();
});

// The panel is only allowed to scan while visible; closing it (Esc / outside click / hide)
// stops the radio watcher tasks immediately.
widget.onVisibilityChange((visible) => {
  if (visible) void startScan();
  else void stopScan();
});

class State {
  get bluetoothRadio() {
    return radios.value.find((radio) => radio.kind === RadioDeviceKind.Bluetooth);
  }

  get devices() {
    return devices.value;
  }

  get isScanning() {
    return isScanning;
  }
  set isScanning(value: boolean) {
    isScanning = value;
  }

  get selectedDeviceId() {
    return selectedDeviceId;
  }
  set selectedDeviceId(value: string | null) {
    selectedDeviceId = value;
  }

  get loadingDeviceId() {
    return loadingDeviceId;
  }
  set loadingDeviceId(value: string | null) {
    loadingDeviceId = value;
  }

  get loadingOperation() {
    return loadingOperation;
  }
  set loadingOperation(value: BluetoothOperation | null) {
    loadingOperation = value;
  }

  get isDevtoolsEnabled() {
    return isDevtoolsEnabled;
  }
}

export const globalState = new State();

// In this files scopes declaration for toolbar and dock plugins are defined

import { type AllSeelenCommandReturns, invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";
import { NotificationsMode } from "@seelen-ui/lib/types";
import { createSubscriber } from "svelte/reactivity";
import { dateState } from "../runes/date.svelte.ts";
import { dedupeBluetoothDevices, getIconNameForBTDevice } from "./bluetoothIcons.ts";

class LazyScope<C extends SeelenCommand> {
  private _ready = $state.raw(false);
  private _data = $state.raw<AllSeelenCommandReturns[C] | null>(null);

  constructor(
    private command: C,
    private event: SeelenEvent,
  ) {}

  get fetching(): boolean {
    return !this._ready;
  }

  get ready(): boolean {
    return this._ready;
  }

  get data(): AllSeelenCommandReturns[C] | null {
    return this._data;
  }

  // Share the feed across all items using this scope, including drag overlays.
  // The reactive fields notify readers. The subscriber owns the feed's lifetime.
  readonly lazyInit = createSubscriber(() => {
    let active = true;
    const subscription = subscribe(this.event, ({ payload }) => {
      if (!active) return;
      this._data = payload as AllSeelenCommandReturns[C];
      this._ready = true;
    });

    invoke(this.command as any)
      .then((data) => {
        if (active && !this._ready) {
          this._data = data as AllSeelenCommandReturns[C];
          this._ready = true;
        }
      })
      .catch((error) => {
        if (!active) return;
        // a failed fetch must not leave the scope fetching forever, that would hide the item
        console.error(`Failed to fetch scope data for ${this.command}:`, error);
        this._ready = true;
      });

    return () => {
      active = false;
      this._data = null;
      this._ready = false;
      // The last item can disappear before the server acknowledges subscribe().
      void subscription.then((unsubscribe) => unsubscribe()).catch(console.error);
    };
  });
}

const _notifications = new LazyScope(SeelenCommand.GetNotifications, SeelenEvent.Notifications);
const _notificationsMode = new LazyScope(
  SeelenCommand.GetNotificationsMode,
  SeelenEvent.NotificationsModeChanged,
);
const _mediaSessions = new LazyScope(SeelenCommand.GetMediaSessions, SeelenEvent.MediaSessions);
const _mediaDevices = new LazyScope(SeelenCommand.GetMediaDevices, SeelenEvent.MediaDevices);
const _networkOnline = new LazyScope(
  SeelenCommand.GetNetworkInternetConnection,
  SeelenEvent.NetworkInternetConnection,
);
const _networkAdapters = new LazyScope(
  SeelenCommand.GetNetworkAdapters,
  SeelenEvent.NetworkAdapters,
);
const _languages = new LazyScope(
  SeelenCommand.SystemGetLanguages,
  SeelenEvent.SystemLanguagesChanged,
);
const _imeState = new LazyScope(SeelenCommand.SystemGetImeState, SeelenEvent.SystemImeStateChanged);
const _user = new LazyScope(SeelenCommand.GetUser, SeelenEvent.UserChanged);
const _bluetoothDevices = new LazyScope(
  SeelenCommand.GetBluetoothDevices,
  SeelenEvent.BluetoothDevicesChanged,
);
const _power = new LazyScope(SeelenCommand.GetPowerStatus, SeelenEvent.PowerStatus);
const _powerMode = new LazyScope(SeelenCommand.GetPowerMode, SeelenEvent.PowerMode);
const _batteries = new LazyScope(SeelenCommand.GetBatteries, SeelenEvent.BatteriesStatus);
const _monitors = new LazyScope(SeelenCommand.SystemGetMonitors, SeelenEvent.SystemMonitorsChanged);
const _disks = new LazyScope(SeelenCommand.GetSystemDisks, SeelenEvent.SystemDisksChanged);
const _networkStatistics = new LazyScope(
  SeelenCommand.GetSystemNetwork,
  SeelenEvent.SystemNetworkChanged,
);
const _memory = new LazyScope(SeelenCommand.GetSystemMemory, SeelenEvent.SystemMemoryChanged);
const _cores = new LazyScope(SeelenCommand.GetSystemCores, SeelenEvent.SystemCoresChanged);
const _gpus = new LazyScope(SeelenCommand.GetSystemGpus, SeelenEvent.SystemGpusChanged);
const _focusedApp = new LazyScope(SeelenCommand.GetFocusedApp, SeelenEvent.GlobalFocusChanged);
const _windows = new LazyScope(SeelenCommand.GetUserAppWindows, SeelenEvent.UserAppWindowsChanged);
const _virtualDesktops = new LazyScope(
  SeelenCommand.StateGetVirtualDesktops,
  SeelenEvent.VirtualDesktopsChanged,
);
const _trayIcons = new LazyScope(SeelenCommand.GetSystemTrayIcons, SeelenEvent.SystemTrayChanged);
const _trashBinInfo = new LazyScope(SeelenCommand.GetTrashBinInfo, SeelenEvent.TrashBinChanged);
const _waveform = new LazyScope(SeelenCommand.GetMediaWaveform, SeelenEvent.MediaWaveform);

type Data = Record<string, unknown>;
export interface ScopesResult {
  fetching: boolean;
  data: Data;
}

export interface ScopeMofidiers {
  userSourceName: string;
}

type ScopeStep = (data: Data, userSourceName: string) => boolean;

// Preserve the existing field order even if the plugin lists its scopes in a different order.
const scopeSteps = new Map<string, ScopeStep>([
  ["date", dateStep],
  ["notifications", notificationsStep],
  ["media", mediaStep],
  ["network", networkStep],
  ["keyboard", keyboardStep],
  ["user", userStep],
  ["bluetooth", bluetoothStep],
  ["power", powerStep],
  ["display", displayStep],
  ["focusedapp", focusedAppStep],
  ["windows", windowsStep],
  ["workspaces", workspacesStep],
  ["disk", diskStep],
  ["networkstatistics", networkStatisticsStep],
  ["memory", memoryStep],
  ["cpu", cpuStep],
  ["gpu", gpuStep],
  ["tray", trayStep],
  ["trashbin", trashBinStep],
  ["waveform", waveformStep],
]);

export function resolveScopes(scopes: string[], { userSourceName }: ScopeMofidiers): ScopesResult {
  const data: Data = {};
  // Most built-in plugins need zero or one scope. Avoid building a set on every update.
  if (scopes.length <= 1) {
    const step = scopes[0] && scopeSteps.get(scopes[0].toLowerCase());
    return { fetching: step ? step(data, userSourceName) : false, data };
  }

  const requested = new Set(scopes.map((s) => s.toLowerCase()));
  let fetching = false;
  for (const [name, step] of scopeSteps) {
    if (!requested.has(name)) continue;
    // Start every requested source even when an earlier one is still loading.
    if (step(data, userSourceName)) fetching = true;
  }
  return { fetching, data };
}

function dateStep(data: Data): boolean {
  data.date = dateState.formatedDate;
  return false;
}

function notificationsStep(data: Data): boolean {
  _notifications.lazyInit();
  _notificationsMode.lazyInit();

  if (_notifications.fetching || _notificationsMode.fetching) {
    return true;
  }

  const notifs = _notifications.data;
  data.count = notifs?.length || 0;
  data.dndActive = _notificationsMode.data !== NotificationsMode.All;
  return false;
}

function mediaStep(data: Data): boolean {
  _mediaSessions.lazyInit();
  _mediaDevices.lazyInit();

  if (_mediaSessions.fetching || _mediaDevices.fetching) {
    return true;
  }

  const [mediaInputs, mediaOutputs] = _mediaDevices.data || [[], []];
  const defaultOutputDevice = mediaOutputs.find((d: any) => d.isDefaultMultimedia);
  const defaultInputDevice = mediaInputs.find((d: any) => d.isDefaultMultimedia);
  const defaultMediaSession = _mediaSessions.data?.find((d: any) => d.default);
  // Defaulting `muted` to true when there is no default device makes "no output
  // device" render with the very same muted icon as a device the user actually
  // muted, so the toolbar reports a mute that does not exist. Falling back to
  // false keeps volume at 0, which renders the distinct "no output" icon.
  const { volume = 0, muted: isMuted = false } = defaultOutputDevice || {};
  const { volume: inputVolume = 0, muted: inputIsMuted = false } = defaultInputDevice || {};

  data.defaultOutputDevice = defaultOutputDevice;
  data.defaultInputDevice = defaultInputDevice;
  data.volume = volume;
  data.isMuted = isMuted;
  data.inputVolume = inputVolume;
  data.inputIsMuted = inputIsMuted;
  data.mediaSession = defaultMediaSession || null;

  return false;
}

function networkStep(data: Data): boolean {
  _networkOnline.lazyInit();
  _networkAdapters.lazyInit();

  if (_networkOnline.fetching || _networkAdapters.fetching) {
    return true;
  }

  const interfaces = _networkAdapters.data;
  const usingInterface = interfaces?.find((i) => i.isDefault) || null;
  data.online = _networkOnline.data;
  data.interfaces = interfaces;
  data.usingInterface = usingInterface;

  return false;
}

function keyboardStep(data: Data): boolean {
  _languages.lazyInit();
  _imeState.lazyInit();

  if (_languages.fetching || _imeState.fetching) {
    return true;
  }

  const languages = _languages.data;
  const imeState = _imeState.data;
  const activeLang = languages?.find((l: any) => l.keyboardLayouts.some((k: any) => k.active)) || languages?.[0];
  const activeKeyboard = activeLang?.keyboardLayouts.find((k: any) => k.active) || activeLang?.keyboardLayouts[0];

  let activeLangPrefix = activeLang?.nativeName
    ?.split("")
    .slice(0, 3)
    .filter((c: any) => !["(", ")", " "].includes(c))
    .join("")
    .toLocaleUpperCase() || "";
  let words = activeKeyboard?.displayName?.split(/[\s\-\(\)]/) || [];
  let activeKeyboardPrefix = words.length > 1
    ? words
      .map((word: any) => word[0])
      .join("")
      .toLocaleUpperCase()
    : words[0]?.slice(0, 3).toLocaleUpperCase() || "";

  data.activeLang = activeLang;
  data.activeKeyboard = activeKeyboard;

  data.activeLangPrefix = activeLangPrefix;
  data.activeKeyboardPrefix = activeKeyboardPrefix;

  data.languages = languages;
  data.imeState = imeState;

  return false;
}

function userStep(data: Data, userSourceName: string): boolean {
  _user.lazyInit();

  if (_user.fetching) {
    return true;
  }

  const user = _user.data;
  const displayName = userSourceName === "xboxGamertag" && user?.xboxGamertag ? user.xboxGamertag : user?.name;
  data.user = { ...user, displayName };

  return false;
}

function bluetoothStep(data: Data): boolean {
  _bluetoothDevices.lazyInit();

  if (_bluetoothDevices.fetching) {
    return true;
  }

  data.devices = dedupeBluetoothDevices(_bluetoothDevices.data || []);
  data.getIconNameForBTDevice = getIconNameForBTDevice;

  return false;
}

function powerStep(data: Data): boolean {
  _power.lazyInit();
  _powerMode.lazyInit();
  _batteries.lazyInit();

  if (_power.fetching || _powerMode.fetching || _batteries.fetching) {
    return true;
  }

  data.power = _power.data;
  data.powerMode = _powerMode.data;
  data.batteries = (_batteries.data ?? []).filter((battery) => Number.isFinite(battery.percentage));

  return false;
}

function displayStep(data: Data): boolean {
  _monitors.lazyInit();

  if (_monitors.fetching) {
    return true;
  }

  const monitors = _monitors.data ?? [];
  const supported = monitors.filter(
    (monitor) => monitor.brightness != null && monitor.brightness >= 0 && monitor.brightness <= 100,
  );
  const brightness = supported.length
    ? supported.reduce((total, monitor) => total + Number(monitor.brightness), 0) / supported.length
    : null;

  data.monitors = monitors;
  data.monitorsWithBrightness = supported;
  data.brightness = brightness;
  data.brightnessSupported = supported.length > 0;
  return false;
}

function focusedAppStep(data: Data): boolean {
  _focusedApp.lazyInit();

  if (_focusedApp.fetching) {
    return true;
  }

  data.focusedApp = _focusedApp.data ?? { name: "", title: "", exe: null, umid: null };

  return false;
}

function windowsStep(data: Data): boolean {
  _windows.lazyInit();

  if (_windows.fetching) {
    return true;
  }

  data.windows = _windows.data || [];

  return false;
}

function workspacesStep(data: Data): boolean {
  _virtualDesktops.lazyInit();

  if (_virtualDesktops.fetching) {
    return true;
  }

  const monitorId = Widget.getCurrent().decoded.monitorId!;
  const vd = _virtualDesktops.data?.monitors?.[monitorId];
  data.workspaces = vd?.workspaces || [];
  data.activeWorkspace = vd?.active_workspace;

  return false;
}

function diskStep(data: Data): boolean {
  _disks.lazyInit();

  if (_disks.fetching) {
    return true;
  }

  data.disks = _disks.data ?? [];

  return false;
}

function networkStatisticsStep(data: Data): boolean {
  _networkStatistics.lazyInit();

  if (_networkStatistics.fetching) {
    return true;
  }

  data.networkStatistics = _networkStatistics.data ?? [];

  return false;
}

function memoryStep(data: Data): boolean {
  _memory.lazyInit();

  if (_memory.fetching) {
    return true;
  }

  data.memory = _memory.data;

  return false;
}

function cpuStep(data: Data): boolean {
  _cores.lazyInit();

  if (_cores.fetching) {
    return true;
  }

  data.cores = _cores.data ?? [];

  return false;
}

function gpuStep(data: Data): boolean {
  _gpus.lazyInit();

  if (_gpus.fetching) {
    return true;
  }

  data.gpus = _gpus.data || [];

  return false;
}

function trayStep(data: Data): boolean {
  _trayIcons.lazyInit();

  if (_trayIcons.fetching) {
    return true;
  }

  data.trayIcons = _trayIcons.data || [];

  return false;
}

function trashBinStep(data: Data): boolean {
  _trashBinInfo.lazyInit();

  if (_trashBinInfo.fetching) {
    return true;
  }

  data.trashBinInfo = _trashBinInfo.data;

  return false;
}

function waveformStep(data: Data): boolean {
  _waveform.lazyInit();

  if (_waveform.fetching) {
    return true;
  }

  data.waveform = _waveform.data;

  return false;
}

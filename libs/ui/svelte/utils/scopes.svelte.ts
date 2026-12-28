// In this files scopes declaration for toolbar and dock plugins are defined

import { type AllSeelenCommandReturns, invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";
import { NotificationsMode } from "@seelen-ui/lib/types";
import { dateState } from "../runes/date.svelte.ts";
import { dedupeBluetoothDevices, getIconNameForBTDevice } from "./bluetoothIcons.ts";
import { ScopedFeed } from "./scopedFeed.ts";

class LazyScope<C extends SeelenCommand> {
  private _ready = $state.raw(false);
  private _data = $state.raw<AllSeelenCommandReturns[C] | null>(null);
  private readonly feed: ScopedFeed<AllSeelenCommandReturns[C]>;

  constructor(command: C, event: SeelenEvent) {
    this.feed = new ScopedFeed({
      subscribe: (onValue) => subscribe(event, ({ payload }) => onValue(payload as AllSeelenCommandReturns[C])),
      fetch: () => invoke(command as any) as Promise<AllSeelenCommandReturns[C]>,
      onValue: (value) => {
        this._data = value;
        this._ready = true;
      },
      onReset: () => {
        this._data = null;
        this._ready = false;
      },
      onError: (kind, error) => {
        console.error(`Failed to ${kind} scope data for ${command}:`, error);
        // A failed fetch must not keep the item hidden forever.
        if (kind === "fetch") this._ready = true;
      },
    });
  }

  get fetching(): boolean {
    return !this._ready;
  }

  get ready(): boolean {
    return this._ready;
  }

  get data(): AllSeelenCommandReturns[C] | null {
    return this._data;
  }

  retain(): () => void {
    return this.feed.retain();
  }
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

interface ScopeLease {
  retain(): () => void;
}

const scopesByName = new Map<string, readonly ScopeLease[]>([
  ["date", [dateState]],
  ["notifications", [_notifications, _notificationsMode]],
  ["media", [_mediaSessions, _mediaDevices]],
  ["network", [_networkOnline, _networkAdapters]],
  ["keyboard", [_languages, _imeState]],
  ["user", [_user]],
  ["bluetooth", [_bluetoothDevices]],
  ["power", [_power, _powerMode, _batteries]],
  ["display", [_monitors]],
  ["focusedapp", [_focusedApp]],
  ["windows", [_windows]],
  ["workspaces", [_virtualDesktops]],
  ["disk", [_disks]],
  ["networkstatistics", [_networkStatistics]],
  ["memory", [_memory]],
  ["cpu", [_cores]],
  ["gpu", [_gpus]],
  ["tray", [_trayIcons]],
  ["trashbin", [_trashBinInfo]],
  ["waveform", [_waveform]],
]);

/** Call from a component effect, returning its cleanup. A removed plugin stops
 * consuming its scopes; other plugins using the same scope retain it. */
export function retainScopes(scopes: string[]): () => void {
  const sources = new Set(scopes.flatMap((name) => scopesByName.get(name.toLowerCase()) ?? []));
  const releases = [...sources].map((source) => source.retain());
  return () => { releases.forEach((release) => release()); };
}

type Data = Record<string, unknown>;
export interface ScopesResult {
  fetching: boolean;
  data: Data;
}

export interface ScopeMofidiers {
  userSourceName: string;
}

export function resolveScopes(scopes: string[], { userSourceName }: ScopeMofidiers): ScopesResult {
  const scopesSet = new Set(scopes.map((s) => s.toLowerCase()));

  let fetching = false;
  const data: Data = {};

  if (scopesSet.has("date")) {
    dateStep(data);
  }

  if (scopesSet.has("notifications")) {
    fetching = notificationsStep(data) || fetching;
  }

  if (scopesSet.has("media")) {
    fetching = mediaStep(data) || fetching;
  }

  if (scopesSet.has("network")) {
    fetching = networkStep(data) || fetching;
  }

  if (scopesSet.has("keyboard")) {
    fetching = keyboardStep(data) || fetching;
  }

  if (scopesSet.has("user")) {
    fetching = userStep(data, userSourceName) || fetching;
  }

  if (scopesSet.has("bluetooth")) {
    fetching = bluetoothStep(data) || fetching;
  }

  if (scopesSet.has("power")) {
    fetching = powerStep(data) || fetching;
  }

  if (scopesSet.has("display")) {
    fetching = displayStep(data) || fetching;
  }

  if (scopesSet.has("focusedapp")) {
    fetching = focusedAppStep(data) || fetching;
  }

  if (scopesSet.has("windows")) {
    fetching = windowsStep(data) || fetching;
  }

  if (scopesSet.has("workspaces")) {
    fetching = workspacesStep(data) || fetching;
  }

  if (scopesSet.has("disk")) {
    fetching = diskStep(data) || fetching;
  }

  if (scopesSet.has("networkstatistics")) {
    fetching = networkStatisticsStep(data) || fetching;
  }

  if (scopesSet.has("memory")) {
    fetching = memoryStep(data) || fetching;
  }

  if (scopesSet.has("cpu")) {
    fetching = cpuStep(data) || fetching;
  }

  if (scopesSet.has("gpu")) {
    fetching = gpuStep(data) || fetching;
  }

  if (scopesSet.has("tray")) {
    fetching = trayStep(data) || fetching;
  }

  if (scopesSet.has("trashbin")) {
    fetching = trashBinStep(data) || fetching;
  }

  if (scopesSet.has("waveform")) {
    fetching = waveformStep(data) || fetching;
  }

  return {
    fetching,
    data,
  };
}

function dateStep(data: Data): void {
  data.date = dateState.formatedDate;
}

function notificationsStep(data: Data): boolean {

  if (_notifications.fetching || _notificationsMode.fetching) {
    return true;
  }

  const notifs = _notifications.data;
  data.count = notifs?.length || 0;
  data.dndActive = _notificationsMode.data !== NotificationsMode.All;
  return false;
}

function mediaStep(data: Data): boolean {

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

  if (_user.fetching) {
    return true;
  }

  const user = _user.data;
  const displayName = userSourceName === "xboxGamertag" && user?.xboxGamertag ? user.xboxGamertag : user?.name;
  data.user = { ...user, displayName };

  return false;
}

function bluetoothStep(data: Data): boolean {

  if (_bluetoothDevices.fetching) {
    return true;
  }

  data.devices = dedupeBluetoothDevices(_bluetoothDevices.data || []);
  data.getIconNameForBTDevice = getIconNameForBTDevice;

  return false;
}

function powerStep(data: Data): boolean {

  if (_power.fetching || _powerMode.fetching || _batteries.fetching) {
    return true;
  }

  data.power = _power.data;
  data.powerMode = _powerMode.data;
  data.batteries = (_batteries.data ?? []).filter((battery) => Number.isFinite(battery.percentage));

  return false;
}

function displayStep(data: Data): boolean {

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

  if (_focusedApp.fetching) {
    return true;
  }

  data.focusedApp = _focusedApp.data ?? { name: "", title: "", exe: null, umid: null };

  return false;
}

function windowsStep(data: Data): boolean {

  if (_windows.fetching) {
    return true;
  }

  data.windows = _windows.data || [];

  return false;
}

function workspacesStep(data: Data): boolean {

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

  if (_disks.fetching) {
    return true;
  }

  data.disks = _disks.data ?? [];

  return false;
}

function networkStatisticsStep(data: Data): boolean {

  if (_networkStatistics.fetching) {
    return true;
  }

  data.networkStatistics = _networkStatistics.data ?? [];

  return false;
}

function memoryStep(data: Data): boolean {

  if (_memory.fetching) {
    return true;
  }

  data.memory = _memory.data;

  return false;
}

function cpuStep(data: Data): boolean {

  if (_cores.fetching) {
    return true;
  }

  data.cores = _cores.data ?? [];

  return false;
}

function gpuStep(data: Data): boolean {

  if (_gpus.fetching) {
    return true;
  }

  data.gpus = _gpus.data || [];

  return false;
}

function trayStep(data: Data): boolean {

  if (_trayIcons.fetching) {
    return true;
  }

  data.trayIcons = _trayIcons.data || [];

  return false;
}

function trashBinStep(data: Data): boolean {

  if (_trashBinInfo.fetching) {
    return true;
  }

  data.trashBinInfo = _trashBinInfo.data;

  return false;
}

function waveformStep(data: Data): boolean {

  if (_waveform.fetching) {
    return true;
  }

  data.waveform = _waveform.data;

  return false;
}

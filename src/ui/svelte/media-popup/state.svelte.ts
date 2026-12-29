import { invoke, SeelenCommand, SeelenEvent, Settings, subscribe, Widget } from "@seelen-ui/lib";
import type { MediaDevice, MediaPlayer } from "@seelen-ui/lib/types";
import { createContext } from "svelte";
import { locale } from "./i18n/index.ts";
import { lazyRune } from "libs/ui/svelte/utils/LazyRune.svelte.ts";

// All players in the popup share visibility events and one clock while playing.
export const [getPlaybackClock, setPlaybackClock] = createContext<{
  readonly active: boolean;
  readonly now: number;
}>();

let widget = Widget.getCurrent();

const settings = lazyRune(() => Settings.getAsync());
Settings.onChange((s) => (settings.value = s));
await settings.init();

$effect.root(() => {
  $effect(() => {
    locale.set(settings.value.language);
  });
});

let mediaDevices = lazyRune(() => invoke(SeelenCommand.GetMediaDevices));
subscribe(SeelenEvent.MediaDevices, mediaDevices.setByPayload);

let mediaSessions = lazyRune(() => invoke(SeelenCommand.GetMediaSessions));
subscribe(SeelenEvent.MediaSessions, mediaSessions.setByPayload);

await Promise.all([mediaDevices.init(), mediaSessions.init()]);

let currentView = $state<"main" | "devices">("main");
let selectedDeviceId = $state<string | null>(null);

function resetView() {
  currentView = "main";
  selectedDeviceId = null;
}

widget.onVisibilityChange((visible) => {
  if (!visible) resetView();
});

widget.window.onFocusChanged((e) => {
  if (!e.payload) resetView();
});

class State {
  get inputs(): MediaDevice[] {
    return mediaDevices.value[0];
  }

  get outputs(): MediaDevice[] {
    return mediaDevices.value[1];
  }

  get sessions(): MediaPlayer[] {
    return mediaSessions.value;
  }

  get defaultInput(): MediaDevice | undefined {
    return this.inputs.find((d) => d.isDefaultMultimedia);
  }

  get defaultOutput(): MediaDevice | undefined {
    return this.outputs.find((d) => d.isDefaultMultimedia);
  }

  get view() {
    return currentView;
  }

  set view(value: "main" | "devices") {
    currentView = value;
  }

  get selectedDeviceId() {
    return selectedDeviceId;
  }

  set selectedDeviceId(value: string | null) {
    selectedDeviceId = value;
  }

  get selectedDevice(): MediaDevice | undefined {
    if (!selectedDeviceId) return undefined;
    return (
      this.inputs.find((d) => d.id === selectedDeviceId) ||
      this.outputs.find((d) => d.id === selectedDeviceId)
    );
  }
}

export const globalState = new State();

import { invoke, SeelenCommand, SeelenEvent, Settings, subscribe, Widget } from "@seelen-ui/lib";
import type { UserAppWindow, UserAppWindowPreview } from "@seelen-ui/lib/types";
import { type LazyRune, lazyRune } from "libs/ui/svelte/utils";
import { locale } from "./i18n/index.ts";
import { ScopedFeed } from "libs/ui/svelte/utils/scopedFeed.ts";

const settings = lazyRune(() => Settings.getAsync());
Settings.onChange((s) => (settings.value = s));

// Same rule as the wallpapers: any performance mode other than "Disabled" pauses live rendering
// (static snapshots are shown instead).
const performanceMode = lazyRune(() => invoke(SeelenCommand.StateGetPerformanceMode));
await subscribe(SeelenEvent.StatePerformanceModeChanged, performanceMode.setByPayload);

const interactables = lazyRune<UserAppWindow[]>(() => invoke(SeelenCommand.GetUserAppWindows));
await subscribe(SeelenEvent.UserAppWindowsChanged, interactables.setByPayload);

// The base64 snapshot cache is large: fetch and subscribe solely while a
// visible preview actually needs fallback. Release data and listeners at hide.
const previews = lazyRune<Record<string, UserAppWindowPreview>>(() => invoke(SeelenCommand.GetUserAppWindowsPreviews));
previews.value = {};
let releaseSnapshots: (() => void) | null = null;
const snapshots = new ScopedFeed<Record<string, UserAppWindowPreview>>({
  subscribe: (onValue) => subscribe(SeelenEvent.UserAppWindowsPreviewsChanged, ({ payload }) => onValue(payload)),
  fetch: () => invoke(SeelenCommand.GetUserAppWindowsPreviews),
  onValue: (value) => { previews.value = value; },
  onReset: () => { previews.value = {}; },
  onError: (kind, error) => console.error(`Failed to ${kind} window snapshot previews`, error),
});

let hwnds = $state<string[]>([]);
// Bumped on every trigger: the popup may be re-triggered for another dock item while visible.
let triggerCount = $state(0);

Widget.self.onTrigger(({ customArgs }) => {
  hwnds = (customArgs?.hwnds as string[]) ?? [];
  triggerCount++;
});

await Promise.all([interactables.init(), settings.init(), performanceMode.init()]);

$effect.root(() => {
  $effect(() => {
    locale.set(settings.value.language);
  });
});

const currentInteractables = $derived(interactables.value?.filter((w) => hwnds.includes(w.id)) ?? []);
const liveEnabled = $derived(performanceMode.value === "Disabled");

class PreviewState {
  enableSnapshotFallback(): void {
    if (!Widget.self.visible || releaseSnapshots) return;
    releaseSnapshots = snapshots.retain();
  }

  disableSnapshotFallback(): void {
    releaseSnapshots?.();
    releaseSnapshots = null;
  }

  get liveEnabled(): boolean {
    return liveEnabled;
  }

  get triggerCount(): number {
    return triggerCount;
  }

  get currentInteractables(): UserAppWindow[] {
    return currentInteractables;
  }

  get previews(): LazyRune<Record<string, UserAppWindowPreview>> {
    return previews;
  }
}

export const previewState = new PreviewState();

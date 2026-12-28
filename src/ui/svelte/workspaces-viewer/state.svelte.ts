import { invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";
import type { Wallpaper } from "@seelen-ui/lib/types";
import { lazyRune } from "libs/ui/svelte/utils";
import type { UserAppWindowPreview } from "@seelen-ui/lib/types";
import { ScopedFeed } from "libs/ui/svelte/utils/scopedFeed.ts";
import { followWidgetFeed } from "libs/ui/svelte/utils/visibleFeed.ts";
import { monitors } from "libs/ui/svelte/runes/monitors.svelte.ts";

let wallpapers = lazyRune(() => invoke(SeelenCommand.StateGetWallpapers));
subscribe(SeelenEvent.StateWallpapersChanged, wallpapers.setByPayload);

let workspaces = lazyRune(() => invoke(SeelenCommand.StateGetVirtualDesktops));
subscribe(SeelenEvent.VirtualDesktopsChanged, workspaces.setByPayload);

let windows = lazyRune(() => invoke(SeelenCommand.GetUserAppWindows));
subscribe(SeelenEvent.UserAppWindowsChanged, windows.setByPayload);

let previews = lazyRune(() => invoke(SeelenCommand.GetUserAppWindowsPreviews));
previews.value = {};
const snapshots = new ScopedFeed<Record<string, UserAppWindowPreview>>({
  subscribe: (onValue) => subscribe(SeelenEvent.UserAppWindowsPreviewsChanged, ({ payload }) => onValue(payload)),
  fetch: () => invoke(SeelenCommand.GetUserAppWindowsPreviews),
  onValue: (value) => { previews.value = value; },
  onReset: () => { previews.value = {}; },
  onError: (kind, error) => console.error(`Failed to ${kind} window snapshots`, error),
});
followWidgetFeed(Widget.self, snapshots);

await Promise.all([
  monitors.init(),
  wallpapers.init(),
  workspaces.init(),
  windows.init(),
]);

$effect.root(() => {
  $effect(() => {
    Widget.self.setPosition(monitors.desktopRect);
  });
});

class State {
  get workspaces() {
    return workspaces.value;
  }
  get windows() {
    return windows.value;
  }
  get previews() {
    return previews.value;
  }
  get wallpapers() {
    return wallpapers.value;
  }

  findWallpaper(wallpaperId: string | undefined | null): Wallpaper | undefined {
    if (!wallpaperId) return undefined;
    return this.wallpapers.find((w) => w.id === wallpaperId);
  }
}

export const state = new State();

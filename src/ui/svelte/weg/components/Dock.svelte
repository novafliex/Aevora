<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { SeelenWegMode, WegPinnedItemsVisibility } from "@seelen-ui/lib/types";
  import { DragDropProvider, DragOverlay } from "@dnd-kit/svelte";
  import { move } from "@dnd-kit/helpers";
  import { onDestroy, onMount } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { BackgroundByLayers } from "libs/ui/svelte/components/BackgroundByLayers";
  import { t } from "../i18n/index.ts";
  import { dockState, listToGroups, HARDCODED_SEPARATOR_LEFT, HARDCODED_SEPARATOR_RIGHT } from "../state/items.svelte.ts";
  import { interactables, focused, players } from "../state/getters.svelte.ts";
  import { settingsState } from "../state/settings.svelte.ts";
  import { systemState } from "../state/system.svelte.ts";
  import { isRunningInTray } from "../state/tray.svelte.ts";
  import { getWindowsForItem, windowsState } from "../state/windows.svelte.ts";
  import { dockCapacity } from "../state/capacity.svelte.ts";
  import { dockShouldBeHidden, setDockIsDraggingItem } from "../state/hidden.svelte.ts";
  import { getSeelenWegMenu } from "../dockMenu.ts";
  import { createDragDropManager } from "libs/ui/dnd.ts";
  import { basename, chooseSource, loadPrefs, preferenceEvent, type MusicPrefs } from "libs/ui/music/policy";
  import type { SwItem } from "../types.ts";
  import DockCapacity from "./DockCapacity.svelte";
  import DockItemsGroup from "./DockItemsGroup.svelte";
  import WegItemSwitch from "./WegItemSwitch.svelte";

  // Workaround for https://github.com/clauderic/dnd-kit/issues/2112
  const manager = createDragDropManager();
  onDestroy(() => manager.destroy());
  let musicPrefs = $state(loadPrefs());
  onMount(() => {
    const listener = listen<MusicPrefs>(preferenceEvent, ({payload}) => { musicPrefs = payload; });
    return () => { listener.then(unlisten => unlisten()); };
  });

  const settings = $derived(settingsState.value as any);
  const isHorizontal = $derived(settings?.position === "Top" || settings?.position === "Bottom");
  const applicationMaterial = $derived.by(() => {
    const box = settingsState.widgetRect.hitboxRect;
    return interactables.value.some(window => {
      if (window.isIconic || window.monitor !== systemState.currentMonitor.id || !window.rect) return false;
      if (window.id === focused.value?.id) return true;
      const rect = window.rect;
      return box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
    });
  });

  function isItemVisible(item: SwItem): boolean {
    const pinnedVisibility = settings?.pinnedItemsVisibility as WegPinnedItemsVisibility;
    const monitor = systemState.currentMonitor;
    const showPinned = pinnedVisibility === WegPinnedItemsVisibility.Always || monitor.isPrimary;

    const media = chooseSource(players.value, musicPrefs);
    if (item.type === "Media") return true;
    if (item.type !== "AppOrFile") return showPinned;
    if (dockState.items.some(entry => entry.type === "Media") && basename(media?.umid) === "qqmusic.exe" &&
      [item.umid, item.path, item.relaunch?.command].some(path => basename(path ?? "") === "qqmusic.exe")) return false;
    if (item.pinned && showPinned) {
      return true;
    }
    return getWindowsForItem(item as any, windowsState.dockWindows).length > 0 || isRunningInTray(item);
  }

  // splits the flat items array (left..., left-separator, center..., right-separator, ...right)
  // into their three groups, same as the toolbar does
  const groupedItems = $derived(listToGroups(dockState.items, true));
  const visibleGroupedItems = $derived.by(() => ({
    left: groupedItems.left.filter(isItemVisible),
    center: groupedItems.center.filter(isItemVisible),
    right: groupedItems.right.filter(isItemVisible),
  }));

  const flatVisibleItems = $derived([...visibleGroupedItems.left, ...visibleGroupedItems.center, ...visibleGroupedItems.right]);
  const horizontallyScrollableItems = $derived(flatVisibleItems.filter(item =>
    item.type !== "Media" && item.id !== HARDCODED_SEPARATOR_LEFT.id && item.id !== HARDCODED_SEPARATOR_RIGHT.id));
  const mediaItems = $derived(flatVisibleItems.filter(item => item.type === "Media"));
  const mediaExpected = $derived(!!chooseSource(players.value, musicPrefs));
  const stackedIds = $derived.by(() => {
    const ids = new Set<string>();
    if (!dockCapacity.stackWindows) return ids;
    for (const item of horizontallyScrollableItems) {
      if (item.type !== "AppOrFile") continue;
      if (getWindowsForItem(item, windowsState.dockWindows).length > 1) ids.add(item.id);
    }
    return ids;
  });
  const isEmpty = $derived(
    [
      ...visibleGroupedItems.left,
      ...visibleGroupedItems.center,
      ...visibleGroupedItems.right,
    ].filter((c) => c.type !== "Separator").length === 0,
  );

  const itemIndexById = $derived.by(() => {
    const map = new Map<string, number>();
    dockState.items.forEach((item, i) => map.set(item.id, i));
    return map;
  });

  function onContextMenu(e: MouseEvent) {
    const alignX = settingsState.popupAlignX;
    const alignY = settingsState.popupAlignY;
    const cursor = { x: e.clientX, y: e.clientY };
    invoke(SeelenCommand.TriggerContextMenu, {
      menu: { ...getSeelenWegMenu($t, cursor), alignX, alignY },
      forwardTo: null,
    });
  }

  function handleDragOver(event: any) {
    const temp = dockState.items.map((item) => item.id);
    const newIds = move(temp, event);
    dockState.items = newIds.map((id) => dockState.items.find((item) => item.id === id)!);
  }

  function handleDragStart() {
    setDockIsDraggingItem(true);
  }

  function handleDragEnd() {
    setDockIsDraggingItem(false);
  }
</script>

<div
  role="toolbar"
  tabindex="0"
  data-has-margin={!!settings?.margin}
  data-size={!isHorizontal && settings?.mode === SeelenWegMode.FullWidth ? "full-width" : "min-content"}
  class="taskbar {settingsState.position.toLowerCase()}"
  data-app-overlap={applicationMaterial}
  class:horizontal={isHorizontal}
  class:vertical={!isHorizontal}
  class:hidden={dockShouldBeHidden.value}
  class:pointer-in-band={dockShouldBeHidden.pointerInBand}
  oncontextmenu={onContextMenu}
>
  <BackgroundByLayers />
  <div class="weg-items-container" class:capacity-layout={isHorizontal}>
    <DragDropProvider
      {manager}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      {#if isHorizontal && !isEmpty}
        <DockCapacity items={horizontallyScrollableItems} {mediaItems} {itemIndexById} {mediaExpected} stackedIds={stackedIds} />
      {:else}
      <div class="weg-items">
        {#if isEmpty}
          <span class="weg-empty-state-label">{$t("weg.empty")}</span>
        {:else}
          <DockItemsGroup id="left" items={visibleGroupedItems.left} {itemIndexById} />
          <DockItemsGroup id="center" items={visibleGroupedItems.center} {itemIndexById} />
          <DockItemsGroup id="right" items={visibleGroupedItems.right} {itemIndexById} />
        {/if}
      </div>
      {/if}

      <DragOverlay>
        {#snippet children(source)}
          {@const overlayItem = dockState.items.find((c) => c.id === source.id)}
          {#if overlayItem}
            <WegItemSwitch item={overlayItem} isOverlay />
          {/if}
        {/snippet}
      </DragOverlay>
    </DragDropProvider>
  </div>
</div>

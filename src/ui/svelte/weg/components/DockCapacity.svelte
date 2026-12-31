<script lang="ts">
  import { onMount, tick } from "svelte";
  import { t } from "../i18n/index.ts";
  import type { SwItem } from "../types.ts";
  import { dockCapacity } from "../state/capacity.svelte.ts";
  import { settingsState } from "../state/settings.svelte.ts";
  import { dismissPreviewWidget } from "../previewWidget.ts";
  import { dockIsDragging } from "../state/hidden.svelte.ts";
  import { ARROW_WIDTH, animationDurationMs, countCapacityItems, planDockCapacity } from "../appManagement/capacity.ts";
  import DraggableItem from "./DraggableItem.svelte";
  import WegItemSwitch from "./WegItemSwitch.svelte";

  let { items, mediaItems, itemIndexById, mediaExpected, stackedIds = new Set<string>() }: {
    items: SwItem[];
    mediaItems: SwItem[];
    itemIndexById: Map<string, number>;
    mediaExpected: boolean;
    stackedIds?: Set<string>;
  } = $props();

  let width = $state(window.innerWidth);
  let viewport: HTMLDivElement;
  let track: HTMLDivElement;
  let mediaSlot: HTMLDivElement;
  let mediaPresent = $state<boolean | null>(null);
  let scrollLeft = $state(0);
  let maxScroll = $state(0);
  let measuring = false;
  let wheelScrolling = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scrollFrame = 0;

  const mediaVisible = $derived(mediaItems.length > 0 && (mediaPresent ?? mediaExpected));
  const capacityCount = $derived(countCapacityItems(items));
  const plan = $derived(planDockCapacity({
    screenWidth: width, percent: dockCapacity.percent, itemCount: capacityCount,
    maxVisible: dockCapacity.maxVisible,
    margin: settingsState.value.margin, padding: settingsState.value.padding,
    gap: settingsState.value.spaceBetweenItems, preferredSize: settingsState.value.size,
    mediaVisible,
  }));
  const overflowing = $derived(plan.overflowing || maxScroll > 1);
  const viewportWidth = $derived(overflowing ? Math.min(plan.viewportWidth, Math.max(0, plan.contentWidth - plan.mediaWidth - plan.mediaGap - 2 * ARROW_WIDTH)) : plan.viewportWidth);
  const leftAvailable = $derived(overflowing && scrollLeft > 1);
  const rightAvailable = $derived(overflowing && scrollLeft < maxScroll - 1);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const animationDuration = $derived(animationDurationMs(dockCapacity.animationMode));
  let knownIds: string[] | null = null;
  let revealReadyAt = performance.now() + 800;

  function instantScroll(): boolean {
    return reduceMotion.matches || dockCapacity.animationMode === "off";
  }

  function readScroll() {
    if (!viewport) return;
    scrollLeft = viewport.scrollLeft;
    maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  }

  function updateMetrics() {
    if (measuring) return;
    measuring = true;
    void tick().then(() => {
      measuring = false;
      if (mediaSlot?.isConnected) mediaPresent = !!mediaSlot.querySelector(".music-capsule:not(.music-empty)");
      readScroll();
      markPartialItems();
      alignAfterLayout();
    });
  }

  function afterScroll() {
    // Coalesce scroll work to one layout read per animation frame; static content
    // does not keep a rAF loop alive (the frame is scheduled only by scroll input).
    if (!scrollFrame) {
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        readScroll();
        if (track) track.querySelectorAll(".capacity-clipped").forEach(item => item.classList.remove("capacity-clipped"));
      });
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      wheelScrolling = false;
      if (!viewport || dockIsDragging.value) return;
      snap();
    }, 140);
  }

  function offsets(): number[] {
    if (!track || !viewport) return [0];
    const origin = track.getBoundingClientRect().left;
    const items = Array.from(track.children).filter(child => child.querySelector(".weg-item"));
    return [...new Set([0, ...items.map(child =>
      Math.max(0, Math.min(maxScroll, Math.round(child.getBoundingClientRect().left - origin)))), maxScroll])].sort((a,b) => a-b);
  }

  function nearestOffset(current: number): number {
    return offsets().reduce((best, value) => Math.abs(value-current) < Math.abs(best-current) ? value : best, 0);
  }

  // Layout changes (items added/removed, width or max-visible changed) can leave
  // the rail between slots; align it immediately without animation so whole icons
  // remain visible and no clipped icons stay hidden at the edges.
  function alignAfterLayout() {
    if (!viewport || dockIsDragging.value || wheelScrolling) return;
    const current = viewport.scrollLeft;
    if (current <= 1) return;
    const target = nearestOffset(current);
    if (Math.abs(target - current) > 1) {
      viewport.scrollTo({ left: target, behavior: "instant" });
    }
  }

  function markPartialItems() {
    if (!viewport || !track || dockIsDragging.value) return;
    const box = viewport.getBoundingClientRect();
    for (const item of Array.from(track.children) as HTMLElement[]) {
      const rect = item.getBoundingClientRect();
      item.classList.toggle("capacity-clipped", rect.left < box.left - 1 || (rect.right > box.right + 1 && rect.width <= box.width));
    }
  }

  function snap() {
    if (!viewport) return;
    const target = nearestOffset(viewport.scrollLeft);
    markPartialItems();
    if (Math.abs(target - viewport.scrollLeft) > 1) viewport.scrollTo({ left: target, behavior: instantScroll() ? "instant" : "smooth" });
  }

  function scrollToStep(direction: number) {
    if (!viewport) return;
    const current = viewport.scrollLeft;
    const positions = offsets();
    const target = direction > 0 ? (positions.find(x=>x > current+1) ?? maxScroll) : (positions.findLast(x=>x < current-1) ?? 0);
    if (Math.abs(target - current) <= 1) return;
    dismissPreviewWidget();
    wheelScrolling = true;
    viewport.scrollTo({ left: target, behavior: instantScroll() ? "instant" : "smooth" });
    afterScroll();
  }

  // A newly added application should not appear off-screen in an overflowed rail.
  // Only react after the initial layout settles and never interrupt drag/wheel input.
  function revealItem(id: string) {
    if (!viewport || !track || dockIsDragging.value || wheelScrolling) return;
    const child = Array.from(track.children).find(
      element => (element as HTMLElement).dataset.itemId === id,
    ) as HTMLElement | undefined;
    if (!child) return;
    const origin = track.getBoundingClientRect().left;
    const rect = child.getBoundingClientRect();
    const itemLeft = Math.max(0, Math.round(rect.left - origin));
    const itemRight = itemLeft + rect.width;
    const viewLeft = viewport.scrollLeft;
    const viewRight = viewLeft + viewport.clientWidth;
    let target = viewLeft;
    if (itemLeft < viewLeft) target = itemLeft;
    else if (itemRight > viewRight) target = itemLeft;
    if (Math.abs(target - viewLeft) <= 1) return;
    const positions = offsets();
    target = positions.reduce((best, value) => Math.abs(value - target) < Math.abs(best - target) ? value : best, 0);
    if (Math.abs(target - viewLeft) <= 1) return;
    wheelScrolling = true;
    viewport.scrollTo({ left: target, behavior: instantScroll() ? "instant" : "smooth" });
    afterScroll();
  }

  function onWheel(e: WheelEvent) {
    if (!viewport || !overflowing || e.ctrlKey || dockIsDragging.value) return;
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    const delta = horizontal ? e.deltaX : e.deltaY;
    if (!delta) return;
    e.preventDefault();
    if (!wheelScrolling) dismissPreviewWidget();
    wheelScrolling = true;
    // Disable CSS snapping during a continuous trackpad gesture. Snap once at rest.
    const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? delta * 16
      : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? delta * viewport.clientWidth : delta;
    viewport.scrollBy({ left: pixels, behavior: "instant" });
    afterScroll();
  }

  onMount(() => {
    const observer = new ResizeObserver(updateMetrics);
    observer.observe(viewport);
    observer.observe(track);
    if (mediaSlot) observer.observe(mediaSlot);
    const mediaObserver = new MutationObserver(updateMetrics);
    if (mediaSlot) mediaObserver.observe(mediaSlot, {childList:true, subtree:true, attributes:true, attributeFilter:["class"]});
    updateMetrics();
    const off = (event: WheelEvent) => onWheel(event);
    viewport.addEventListener("wheel", off, { passive: false });
    return () => {
      observer.disconnect();
      mediaObserver.disconnect();
      viewport.removeEventListener("wheel", off);
      clearTimeout(timer);
      if (scrollFrame) cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
    };
  });
  $effect(() => {
    viewportWidth; items.length; mediaItems.length; dockIsDragging.value;
    updateMetrics();
  });
  $effect(() => {
    const ids = items.map(item => item.id);
    if (knownIds === null) {
      knownIds = ids;
      return;
    }
    const added = ids.find(id => !knownIds!.includes(id));
    knownIds = ids;
    if (!added || performance.now() < revealReadyAt) return;
    void tick().then(() => revealItem(added));
  });
</script>

<svelte:window bind:innerWidth={width} />
<div class="dock-capacity"
  data-animations={dockCapacity.animationMode}
  style="--dock-capacity-gap:{plan.mediaGap}px;--dock-media-width:{plan.mediaWidth}px;--dock-arrow-width:{ARROW_WIDTH}px;--dock-hover-scale:{dockCapacity.hoverScale};--dock-animation-duration:{animationDuration}ms"
  data-overflow={overflowing}>
    <div class="dock-apps" class:empty={items.length === 0} style:--config-item-size="{plan.itemSize}px">
      {#if overflowing}
        <button class="capacity-arrow" class:unavailable={!leftAvailable} disabled={!leftAvailable}
          aria-label={$t("weg.scroll_left")} title={$t("weg.scroll_left")} onclick={() => scrollToStep(-1)}
          oncontextmenu={(e) => e.stopPropagation()}>‹</button>
      {/if}
      <div class="dock-app-viewport" bind:this={viewport} style:width="{viewportWidth}px"
        data-scrolling={wheelScrolling ? "true" : undefined} onscroll={afterScroll} role="group" aria-label={$t("weg.applications")}>
        <div class="dock-app-track" bind:this={track}>
          {#each items as item (item.id)}
            <DraggableItem {item} index={itemIndexById.get(item.id) ?? 0} stacked={stackedIds.has(item.id)}>
              <WegItemSwitch {item} />
            </DraggableItem>
          {/each}
        </div>
      </div>
      {#if overflowing}
        <button class="capacity-arrow" class:unavailable={!rightAvailable} disabled={!rightAvailable}
          aria-label={$t("weg.scroll_right")} title={$t("weg.scroll_right")} onclick={() => scrollToStep(1)}
          oncontextmenu={(e) => e.stopPropagation()}>›</button>
      {/if}
    </div>
  <div class="dock-capacity-media" bind:this={mediaSlot} data-compact={plan.mediaWidth < 370} data-tiny={plan.mediaWidth < 160}>
    {#each mediaItems as item (item.id)}
      <DraggableItem {item} index={itemIndexById.get(item.id) ?? 0}><WegItemSwitch {item} /></DraggableItem>
    {/each}
  </div>
</div>

<style>
  .dock-capacity { display:flex; align-items:center; gap:var(--dock-capacity-gap); width:max-content; }
  .dock-apps { display:flex; align-items:center; flex:none; }
  .dock-app-viewport {
    overflow-x:auto; overflow-y:hidden; scrollbar-width:none;
    scroll-snap-type:x mandatory; flex:none; padding-block:6px;
    margin-block:-6px; outline:none;
  }
  .dock-apps.empty { display:none; }
  .dock-app-viewport[data-scrolling="true"] { scroll-snap-type:none; }
  .dock-app-track {
    width:max-content; display:flex; align-items:center; gap:var(--config-space-between-items);
  }
  .dock-app-track :global(.weg-item-drag-container) {
    flex:none;
  }
  .dock-app-track :global(.weg-item-drag-container:has(> .weg-item-overlay)) {
    min-width:var(--config-item-size); scroll-snap-align:start;
  }
  .dock-app-track :global(.capacity-clipped) { visibility:hidden; pointer-events:none; }
  .dock-app-track :global(.weg-separator) { width:1px; }
  .capacity-arrow {
    width:var(--dock-arrow-width); height:32px; flex:none; padding:0;
    border:0; border-radius:9px; background:transparent;
    color:var(--fliex-dock-foreground, var(--slu-std-fg-color, #fff));
    font:400 25px/1 "Segoe UI",sans-serif; cursor:pointer;
    display:grid; place-items:center;
  }
  .capacity-arrow:hover { background:var(--slu-std-ui-hover-overlay, rgba(255,255,255,.09)); }
  /* Give application and system icons the same center within each square slot. */
  .dock-app-track :global(.weg-item-overlay:has(> .weg-item .weg-item-icon)),
  .dock-app-track :global(.weg-item-overlay > .weg-item:has(.weg-item-icon)) {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: 0;
  }
  .dock-app-track :global(.weg-item-overlay > .weg-item .weg-item-icon) {
    display: block;
    margin: 0;
    object-fit: contain;
  }
  :global(.dock-app-track .weg-item-overlay) {
    transition: transform var(--dock-animation-duration, 180ms) cubic-bezier(.2,.8,.2,1);
    transform-origin: center center;
  }
  :global(.dock-app-track .weg-item-drag-container:not(.dragging):hover .weg-item-overlay) {
    transform: scale(var(--dock-hover-scale, 1.2));
    z-index: 2;
  }
  :global(.dock-capacity[data-animations="off"] .weg-item-overlay) {
    transition: none !important;
    transform: none !important;
  }
  :global(.dock-app-track .weg-item-drag-container[data-stack="true"]:not(.dragging) .weg-item-overlay) {
    isolation: isolate;
  }
  :global(.dock-app-track .weg-item-drag-container[data-stack="true"]:not(.dragging) .weg-item-overlay::before) {
    content: "";
    position: absolute;
    inset: 4px -4px -4px 4px;
    border-radius: var(--item-border-radius, 12px);
    background: var(--slu-std-bg-light-color, rgba(255,255,255,.12));
    opacity: .55;
    z-index: -1;
    pointer-events: none;
  }
  .capacity-arrow.unavailable { visibility:hidden; pointer-events:none; }
  .dock-capacity-media { flex:none; display:flex; align-items:center; }
  .dock-capacity-media:not(:has(.music-capsule:not(.music-empty))) { display:none; }
  :global(.taskbar) .dock-capacity-media :global(.music-capsule) {
    box-sizing:border-box; width:var(--dock-media-width)!important;
    min-width:0!important; max-width:var(--dock-media-width)!important;
    height:var(--config-item-size);
  }
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-capsule) {
    gap:4px!important; padding:0 3px 0 7px; 
  }
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-cover) { width:30px!important; height:30px!important; }
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-info) { gap:5px; }
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-time) { display:none; }
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-controls button),
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-details) { width:28px!important; height:32px!important; }
  :global(.taskbar) .dock-capacity-media[data-tiny="true"] :global(.music-info),
  :global(.taskbar) .dock-capacity-media[data-tiny="true"] :global(.music-progress) { display:none; }
  :global(.taskbar) .dock-capacity-media[data-tiny="true"] :global(.music-controls button),
  :global(.taskbar) .dock-capacity-media[data-tiny="true"] :global(.music-details) { width:24px!important; }
  :global(.taskbar) .dock-capacity-media[data-compact="true"] :global(.music-progress) {
    left:42px!important; right:119px!important; width:calc(100% - 161px)!important;
  }
</style>

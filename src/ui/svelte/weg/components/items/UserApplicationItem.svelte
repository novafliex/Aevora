<script lang="ts">
  import { fitDockIcon } from "../../appManagement/iconFit.ts";
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { type UserAppWindow, WegMiddleClickAction, WindowAttention } from "@seelen-ui/lib/types";
  import { FileIcon } from "libs/ui/svelte/components/Icon/index.ts";
  import { t } from "../../i18n/index.ts";
  import type { AppOrFileWegItem } from "../../types.ts";
  import { settingsState } from "../../state/settings.svelte.ts";
  import { focused } from "../../state/windows.svelte.ts";
  import { openUserApplicationContextMenu } from "../../appMenu.ts";
  import { launchItem } from "../../appManagement/launch.ts";
  import { launchOrActivate } from "../../appManagement/launchOrActivate.ts";
  import { jumpListsState } from "../../state/jumpLists.ts";
  import { getAppTrayIcons } from "../../state/tray.svelte.ts";
  import {
    dismissPreviewWidget,
    hoverPreviewDelay,
    onHoverPreviewItemLeave,
    triggerPreviewWidget,
  } from "../../previewWidget.ts";
  import { CssHandled } from "libs/ui/svelte/utils/animations.ts";
  import { getBadge } from "../../state/badge.svelte.ts";
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import { onDestroy } from "svelte";

  interface Props {
    item: AppOrFileWegItem;
    windows: UserAppWindow[];
  }

  let { item, windows }: Props = $props();

  $effect(() => jumpListsState.load(item));

  const settings = $derived(settingsState.value as any);

  const badge = $derived(getBadge(item, windows));

  const itemLabel = $derived(
    settings?.showWindowTitle && windows.length ? windows[0]!.title : null,
  );
  // Alive in the system tray without a window: still a running application.
  const trayIcons = $derived(getAppTrayIcons(item));
  const isHiddenRunning = $derived(windows.length === 0 && trayIcons.length > 0);
  const isRunning = $derived(windows.length > 0 || isHiddenRunning);
  const isFocused = $derived(windows.some((w) => w.id === focused.value?.id));
  const isFlashing = $derived(windows.some((w) => w.attention === WindowAttention.Flashing));
  const needsAttention = $derived(
    isFlashing || windows.some((w) => w.attention === WindowAttention.Highlighted),
  );

  let itemEl: HTMLDivElement | null = $state(null);
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  function cancelHover() {
    clearTimeout(hoverTimer);
  }
  function onPointerEnter(e: PointerEvent) {
    cancelHover();
    if (e.pointerType !== "mouse" || windows.length === 0 || e.buttons !== 0
      || itemEl?.closest(".dock-app-viewport[data-scrolling=true]")) return;
    hoverTimer = setTimeout(() => {
      if (itemEl && windows.length > 0) triggerPreviewWidget(itemEl, windows, true).catch(console.error);
    }, hoverPreviewDelay());
  }
  function onPointerLeave() {
    cancelHover();
    if (itemEl) onHoverPreviewItemLeave(itemEl);
  }
  onDestroy(cancelHover);

  function onClick() {
    cancelHover();
    dismissPreviewWidget();
    // Launch or Activate: one entry for every application (see appManagement/launchOrActivate.ts).
    launchOrActivate(item, windows, trayIcons).catch(console.error);
  }

  function onAuxClick(e: MouseEvent) {
    if (e.button !== 1) return;
    if (settings?.middleClickAction === WegMiddleClickAction.OpenNewInstance) {
      launchItem(item, false);
    } else {
      const win = windows[0];
      if (win) invoke(SeelenCommand.WegCloseApp, { id: win.id });
    }
  }

  function onContextMenu(e: MouseEvent) {
    cancelHover();
    dismissPreviewWidget();
    e.stopPropagation();
    openUserApplicationContextMenu({
      t: $t,
      item,
      windows,
      alignX: settingsState.popupAlignX,
      alignY: settingsState.popupAlignY,
    });
  }
</script>

<div
  use:fitDockIcon
  bind:this={itemEl}
  data-dock-app
  role="menu"
  tabindex="0"
  class="weg-item-overlay"
  onpointerenter={onPointerEnter}
  onpointerleave={onPointerLeave}
  onpointerdown={cancelHover}
>
  <div
    role="menuitem"
    tabindex="0"
    class="weg-item"
    data-tooltip={windows.length ? undefined : item.displayName}
    data-tooltip-origin-y={settingsState.tooltipOrigin.y}
    data-tooltip-origin-x={settingsState.tooltipOrigin.x}
    data-tooltip-align-x={settingsState.popupAlignX}
    data-tooltip-align-y={settingsState.popupAlignY}
    onclick={onClick}
    onauxclick={onAuxClick}
    oncontextmenu={onContextMenu}
    onkeypress={() => {}}
  >
    <FileIcon class="weg-item-icon" path={item.relaunch?.icon || item.path} umid={item.umid} />
    {#if itemLabel}
      <div class="weg-item-title">{itemLabel}</div>
    {/if}

    {#if needsAttention}
      <div
        class="weg-item-attention-indicator"
        class:weg-item-attention-indicator-flashing={isFlashing}
      >
      </div>
    {/if}
  </div>

  {#if badge}
    <div class="weg-item-badge" transition:CssHandled>
      {#if badge.type === "count"}
        {badge.count > 99 ? "99+" : badge.count}
      {:else if badge.type === "color"}
        <div class="weg-item-badge-color" style:background-color={badge.color}></div>
      {:else if badge.type === "icon"}
        <Icon name={badge.name} />
      {:else if badge.type === "image"}
        <img src={badge.src} alt="" />
      {/if}
    </div>
  {/if}

  {#if settings?.showInstanceCounter && windows.length > 1}
    <div class="weg-item-instance-counter-badge" transition:CssHandled>
      {windows.length}
    </div>
  {/if}

  {#if isRunning}
    <div
      class="weg-item-open-sign"
      class:weg-item-open-sign-active={isRunning}
      class:weg-item-open-sign-focused={isFocused}
      class:weg-item-open-sign-attention={needsAttention}
    >
    </div>
  {/if}
</div>

<style>
  .weg-item-badge-color {
    width: 100%;
    height: 100%;
  }
</style>

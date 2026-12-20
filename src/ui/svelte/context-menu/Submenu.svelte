<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import type { Alignment, ContextMenuItem } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon/index.ts";
  import { state as gState } from "./state.svelte";

  let { item }: { item: Extract<ContextMenuItem, { type: "Submenu" }> } = $props();
  let focused = $state(false);

  function open(event: MouseEvent) {
    if (!item.items.length) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();

    void invoke(SeelenCommand.TriggerContextMenu, {
      menu: {
        identifier: item.identifier,
        items: item.items,
        alignX: "Start" as Alignment,
        alignY: (rect.top + 260 > window.innerHeight ? "End" : "Start") as Alignment,
        meta: gState.data?.meta,
      },
      forwardTo: gState.forwardTo || gState.owner,
    });
  }
</script>
<button type="button" role="menuitem" aria-haspopup="menu" class="menu-item" data-skin="transparent"  data-menu-row onfocus={() => { focused = true; gState.focusItem(); }} onblur={() => { focused = false; }} onclick={open}>
  {#if item.icon?.startsWith("http://asset.localhost")}
    <img class="menu-item-img-icon" src={item.icon} alt="" />
  {:else if item.icon}
    <Icon iconName={item.icon as any} />
  {/if}
  <span class="menu-item-label">{item.label}</span>
  <Icon class="menu-item-chevron" iconName={item.icon ? "IoChevronForward" : "IoChevronDown"} />
</button>




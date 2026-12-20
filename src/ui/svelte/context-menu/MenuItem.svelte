<script lang="ts">
  import type { ContextMenuCallbackPayload, ContextMenuItem } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon/index.ts";
  import { emitTo } from "@tauri-apps/api/event";
  import { closeContextMenuChain, state as gState } from "./state.svelte";

  let { item, parent = null }: { item: Extract<ContextMenuItem, { type: "Item" }>; parent?: HTMLElement | null } = $props();
  let checked = $state(false);
  let focused = $state(false);
  $effect.pre(() => { checked = !!item.checked; });

  function emit(): boolean {
    const target = gState.forwardTo || gState.owner;
    if (!target || item.disabled) return false;
    void emitTo<ContextMenuCallbackPayload>(target, item.callbackEvent, {
      key: item.key, value: item.value, checked: item.checked != null ? !checked : null, meta: gState.data?.meta,
    });
    return true;
  }

  function select() {
    if (!emit()) return;
    // Radio groups and media actions are terminal. Closing must run after emitTo
    // to allow the owner time to persist the mode before it paints again.
    if (item.key.startsWith("policy-") || item.callbackEvent.startsWith("fliex::music-menu::")) {
      closeContextMenuChain();
      return;
    }
    if (item.checked != null) checked = !checked;
    else closeContextMenuChain();
  }

  function secondary() {
    if (!item.secondaryAction) return;
    const target = gState.forwardTo || gState.owner;
    if (!target) return;
    void emitTo<ContextMenuCallbackPayload>(target, item.secondaryAction.callbackEvent, {
      key: item.secondaryAction.key, value: item.secondaryAction.value, checked: null, meta: gState.data?.meta,
    });
  }
</script>

{#snippet row()}
  <button
    type="button"
    role={item.checked != null ? "menuitemcheckbox" : "menuitem"}
    aria-checked={item.checked != null ? checked : undefined}
    class="menu-item"
    class:danger={item.danger}
    disabled={item.disabled}
    title={item.tooltip}
    data-menu-row
    data-disabled={item.disabled ? "" : undefined}
    data-skin="transparent"
    onfocus={() => { focused = true; gState.focusItem(); }}
    onblur={() => { focused = false; }}
    onclick={select}
  >
    {#if item.icon?.startsWith("http://asset.localhost")}
      <img class="menu-item-img-icon" src={item.icon} alt="" />
    {:else if item.icon}
      <Icon iconName={item.icon as any} />
    {/if}
    <span class="menu-item-label">{item.label}</span>
    {#if checked}
      <svg class="menu-check" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m3.4 8.3 2.8 2.8 6.4-6.4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.4"/></svg>
    {/if}
  </button>
{/snippet}

{#if item.secondaryAction}
  <div class="menu-item-row">
    {@render row()}
    <button type="button" class="menu-item-secondary" disabled={item.disabled} title={item.secondaryAction.tooltip} data-skin="transparent" tabindex="-1" onclick={secondary}>
      <Icon iconName={item.secondaryAction.icon as any} />
    </button>
  </div>
{:else}
  {@render row()}
{/if}



<script lang="ts">
  import type { ContextMenuCallbackPayload, ContextMenuItem } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { emitTo } from "@tauri-apps/api/event";
  import { closeContextMenuChain, state as gState } from "./state.svelte";

  interface MenuItemProps {
    item: Extract<ContextMenuItem, { type: "Item" }>;
  }

  let { item }: MenuItemProps = $props();

  // Optimistic state for checked
  let internalChecked = $state(false);

  $effect.pre(() => {
    internalChecked = !!item.checked;
  });

  function emit(callbackEvent: string, payload: Omit<ContextMenuCallbackPayload, "meta">): boolean {
    let target = gState.forwardTo || gState.owner;

    if (!target) {
      console.warn("Context menu has no target to emit to");
      return false;
    }

    if (item.disabled) {
      return false;
    }

    emitTo<ContextMenuCallbackPayload>(target, callbackEvent, { ...payload, meta: gState.data?.meta });
    return true;
  }

  function handleClick() {
    const checked = item.checked !== null ? !internalChecked : null;
    if (!emit(item.callbackEvent, { key: item.key, value: item.value, checked })) {
      return;
    }

    // Radio groups are rebuilt from the selected mode when reopened.
    if (item.key.startsWith("policy-") || item.callbackEvent.startsWith("fliex::music-menu::")) {
      closeContextMenuChain();
      return;
    }
    if (checked !== null) {
      // Toggle optimistic state
      internalChecked = checked;
    } else {
      closeContextMenuChain();
    }
  }

  function handleSecondaryClick() {
    const action = item.secondaryAction!;
    emit(action.callbackEvent, { key: action.key, value: action.value, checked: null });
  }
</script>

{#snippet button()}
  <button
    class="menu-item"
    class:danger={item.danger}
    disabled={item.disabled}
    title={item.tooltip}
    data-skin="transparent"
    onclick={handleClick}
  >
    {#if item.checked !== null}
      <span style="width:14px;text-align:center">{internalChecked?"✓":""}</span>
    {/if}
    {#if item.icon?.startsWith("http://asset.localhost")}
      <img class="menu-item-img-icon" src={item.icon} alt="" />
    {:else}
      <Icon iconName={item.icon as any} />
    {/if}
    <span class="menu-item-label">{item.label}</span>
  </button>
{/snippet}

{#if item.secondaryAction}
  <div class="menu-item-row">
    {@render button()}
    <button
      class="menu-item-secondary"
      disabled={item.disabled}
      title={item.secondaryAction.tooltip}
      data-skin="transparent"
      onclick={handleSecondaryClick}
    >
      <Icon iconName={item.secondaryAction.icon as any} />
    </button>
  </div>
{:else}
  {@render button()}
{/if}

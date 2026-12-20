<script lang="ts">
  import { Widget } from "@seelen-ui/lib";
  import { state } from "./state.svelte";
  import MenuItem from "./MenuItem.svelte";
  import Submenu from "./Submenu.svelte";

  $effect(() => {
    Widget.getCurrent().ready();
  });
</script>

<div class="slu-std-popover context-menu">
  {#each state.data?.items || [] as item}
    {#if item.type === "Separator"}
      <hr />
    {:else if item.type === "Header"}
      <div class="menu-header">{item.label}</div>
    {:else if item.type === "Item"}
      <MenuItem {item} />
    {:else if item.type === "Submenu"}
      <Submenu {item} />
    {/if}
  {/each}
</div>

<style>
  /* a long menu (jump list + actions) scrolls instead of being cut off by the screen edge */
  .context-menu {
    max-height: 100vh;
    color:#f5f5f6;background:linear-gradient(145deg,#303034f2,#18181bed);border:1px solid #ffffff26;border-radius:15px;box-shadow:inset 0 1px #ffffff0a;font-size:13px;
    overflow-y: auto;
    overflow-x: hidden;
  }
</style>

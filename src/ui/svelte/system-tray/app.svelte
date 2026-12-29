<script lang="ts">
  import { state as gState } from "./state.svelte";
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import { DragDropProvider } from "@dnd-kit/svelte";
  import { move } from "@dnd-kit/helpers";
  import { onDestroy, untrack } from "svelte";
  import { createDragDropManager } from "libs/ui/dnd.ts";
  import EmptyState from "libs/ui/svelte/popover/EmptyState.svelte";
  import TrayEntry from "./TrayEntry.svelte";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  $effect(() => {
    Widget.getCurrent().ready();
  });

  const GUIDS_TO_IGNORE = [
    "7820ae73-23e3-4229-82c1-e41cb67d5b9c", // speaker volument icon
    "7820ae74-23e3-4229-82c1-e41cb67d5b9c", // network icon
    "7820ae75-23e3-4229-82c1-e41cb67d5b9c", // battery icon
  ];

  const items = $derived(
    gState.trayItems.filter(
      (item) => item.isVisible && (!item.guid || !GUIDS_TO_IGNORE.includes(item.guid)),
    ),
  );

  // Workaround for https://github.com/clauderic/dnd-kit/issues/2112
  const manager = createDragDropManager();
  onDestroy(() => manager.destroy());

  // svelte-ignore state_referenced_locally
  let itemsSnapshop = $state.raw(items);
  // svelte-ignore state_referenced_locally
  let snapshotIds = items.map((item) => item.sessionId);
  $effect(() => {
    const ids = items.map((item) => item.sessionId);
    const sameIcons = ids.length === snapshotIds.length && ids.every((id, i) => id === snapshotIds[i]);
    snapshotIds = ids;

    if (sameIcons) {
      // only the data of the icons changed (tooltip, image...), refresh them keeping the
      // order of the drag in progress instead of cancelling it
      const byId = new Map(items.map((item) => [item.sessionId, item]));
      itemsSnapshop = untrack(() => itemsSnapshop).map((item) => byId.get(item.sessionId) ?? item);
      return;
    }

    manager.actions.stop({ canceled: true });
    itemsSnapshop = items;
  });

  function handleDragOver(event: any) {
    const currentKeys = itemsSnapshop.map((item) => item.sessionId);
    const newKeys = move(currentKeys, event);
    if (newKeys === currentKeys) {
      return;
    }
    const byKey = new Map(itemsSnapshop.map((item) => [item.sessionId, item]));
    itemsSnapshop = newKeys.map((key) => byKey.get(key)!);
  }

  function handleDragEnd(event: any) {
    if (event.canceled) {
      itemsSnapshop = items;
      return;
    }
    const currentKeys = items.map((item) => item.sessionId);
    const newKeys = itemsSnapshop.map((item) => item.sessionId);
    if (newKeys.every((key, i) => key === currentKeys[i])) {
      return;
    }
    invoke(SeelenCommand.SetSystemTrayIconsOrder, { ids: newKeys });
  }
</script>

<div class={["slu-std-popover", "system-tray", "aevora-panel-stack"]}>
  <header class="aevora-panel-header">
    <h2 class="aevora-panel-title">{L("系统托盘", "System tray")}</h2>
  </header>
  {#if itemsSnapshop.length === 0}
    <EmptyState
      icon="TbInbox"
      title={L("暂无托盘图标", "No tray icons")}
      description={L("后台应用显示托盘图标后会出现在这里。", "Tray icons from background apps will appear here.")}
    />
  {:else}
    <div class="aevora-scroll system-tray-list">
      <DragDropProvider {manager} onDragOver={handleDragOver} onDragEnd={handleDragEnd}>
        {#each itemsSnapshop as item, index (item.sessionId)}
          <TrayEntry {item} {index} />
        {/each}
      </DragDropProvider>
    </div>
  {/if}
</div>

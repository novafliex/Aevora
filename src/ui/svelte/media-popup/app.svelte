<script lang="ts">
  import { globalState } from "./state.svelte";
  import { Widget } from "@seelen-ui/lib";
  import MainView from "./components/MainView.svelte";
  import DeviceView from "./components/DeviceView.svelte";

  function handleBack() {
    globalState.view = "main";
    globalState.selectedDeviceId = null;
  }

  $effect(() => {
    Widget.getCurrent().ready();
  });
</script>

<div class="slu-std-popover media-popup">
  {#if globalState.view === "main"}
    <MainView />
  {:else}
    <DeviceView onBack={handleBack} />
  {/if}
</div>

<style>
  :global(.slu-std-popover.media-popup) {
    width: 370px;
    color:#f5f5f6;background:linear-gradient(145deg,#303034f2,#18181bed);border:1px solid #ffffff26;border-radius:15px;box-shadow:inset 0 1px #ffffff0a;font-size:13px;
    overflow-x: hidden;
  }
</style>

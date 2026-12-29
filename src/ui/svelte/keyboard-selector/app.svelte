<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import { state as selectorState } from "./state.svelte";
  import { t } from "./i18n";

  let error = $state<string | null>(null);

  $effect(() => {
    Widget.getCurrent().ready();
  });

  async function onKeyboardClick(id: string, handle: string) {
    error = null;
    try {
      await invoke(SeelenCommand.SystemSetKeyboardLayout, { id, handle });
    } catch (cause) {
      console.error(cause);
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  function openKeyboardSettings() {
    invoke(SeelenCommand.OpenFile, { path: "ms-settings:keyboard" }).catch(console.error);
  }
</script>

<div class={["slu-std-popover", "keyboard-selector", "aevora-panel-stack"]}>
  <header class="aevora-panel-header">
    <h2 class="aevora-panel-title">{$t("title")}</h2>
    <button
      type="button"
      class="aevora-icon-button"
      aria-label={$t("more")}
      title={$t("more")}
      onclick={openKeyboardSettings}
    >
      <Icon iconName="MdSettings" />
    </button>
  </header>

  {#if error}
    <div class="aevora-error" role="alert">{error}</div>
  {/if}

  <div class="keyboard-selector-body aevora-list">
    {#each selectorState.langs as lang, li}
      {#each lang.keyboardLayouts as keyboard, ki (`${li}-${keyboard.handle}-${ki}`)}
        <button
          type="button"
          class="layout aevora-list-row"
          class:layout-active={keyboard.active}
          data-selected={keyboard.active}
          onclick={() => void onKeyboardClick(keyboard.id, keyboard.handle)}
        >
          <span class="aevora-list-icon" data-active={keyboard.active}>
            <Icon iconName="FaRegKeyboard" />
          </span>
          <span class="aevora-list-text">
            <span class="aevora-list-title">{lang.name}</span>
            <span class="aevora-list-subtitle">{keyboard.displayName}</span>
          </span>
          {#if keyboard.active}
            <span class="aevora-list-trailing"><Icon iconName="TbCheck" /></span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>

  <footer class="aevora-footer">
    <button type="button" class="aevora-link" onclick={openKeyboardSettings}>
      {$t("more")}
    </button>
  </footer>
</div>

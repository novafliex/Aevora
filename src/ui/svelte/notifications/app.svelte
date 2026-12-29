<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import { NotificationsMode } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import FileIcon from "libs/ui/svelte/components/Icon/FileIcon.svelte";
  import EmptyState from "libs/ui/svelte/popover/EmptyState.svelte";
  import { globalState } from "./state.svelte";
  import { groupNotifications } from "./grouping.ts";
  import Notification from "./components/Notification.svelte";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let clearing = $state(false);
  let dndPending = $state(false);
  let error = $state<string | null>(null);
  let expanded = $state<Record<string, boolean>>({});

  $effect(() => {
    Widget.getCurrent().ready();
  });

  const groups = $derived(groupNotifications(globalState.notifications));
  const isDndActive = $derived(globalState.focusAssistMode !== NotificationsMode.All);

  async function handleClearAll() {
    if (clearing || globalState.notifications.length === 0) return;
    clearing = true;
    error = null;
    try {
      await invoke(SeelenCommand.NotificationsCloseAll);
    } catch (cause) {
      console.error("Failed to clear notifications:", cause);
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      clearing = false;
    }
  }

  async function toggleDnd() {
    if (dndPending) return;
    dndPending = true;
    error = null;
    try {
      await invoke(SeelenCommand.SetNotificationsMode, {
        mode: isDndActive ? NotificationsMode.All : NotificationsMode.PriorityOnly,
      });
    } catch (cause) {
      console.error("Failed to toggle do not disturb:", cause);
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      dndPending = false;
    }
  }

  async function handleOpenSettings() {
    error = null;
    try {
      await invoke(SeelenCommand.OpenFile, { path: "ms-settings:notifications" });
    } catch (cause) {
      console.error("Failed to open notification settings:", cause);
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }
</script>

<div class="slu-std-popover notifications-popup aevora-panel-stack">
  <header class="aevora-panel-header">
    <h2 class="aevora-panel-title">{L("通知", "Notifications")}</h2>
    <button
      type="button"
      class="aevora-icon-button"
      data-active={isDndActive}
      aria-pressed={isDndActive}
      aria-label={L("勿扰模式", "Do not disturb")}
      title={isDndActive ? L("关闭勿扰模式", "Turn off do not disturb") : L("开启勿扰模式", "Turn on do not disturb")}
      disabled={dndPending}
      onclick={toggleDnd}
    >
      <Icon iconName={isDndActive ? "IoMoon" : "IoMoonOutline"} />
    </button>
    {#if globalState.notifications.length > 0}
      <button
        type="button"
        class="aevora-button"
        data-variant="ghost"
        disabled={clearing}
        onclick={handleClearAll}
      >
        {L("全部清除", "Clear all")}
      </button>
    {/if}
  </header>

  {#if error}
    <div class="aevora-error" role="alert">{error}</div>
  {/if}

  {#if groups.length === 0}
    <EmptyState
      icon="TbBell"
      title={L("暂无通知", "No notifications")}
      description={L("新的系统通知会显示在这里。", "New system notifications will appear here.")}
    />
  {:else}
    <div class="aevora-scroll notifications-list">
      {#each groups as group (group.key)}
        {#if group.notifications.length === 1}
          <Notification notification={group.notifications[0]!} />
        {:else}
          {@const isExpanded = expanded[group.key] === true}
          {@const latest = group.notifications[0]!}
          <section class="notification-group">
            <button
              type="button"
              class="notification-group-head"
              aria-expanded={isExpanded}
              onclick={() => (expanded = { ...expanded, [group.key]: !isExpanded })}
            >
              <FileIcon class="notification-app-icon" umid={group.appUmid} />
              <span class="notification-group-text">
                <strong>{group.appName}</strong>
                <small>
                  {group.notifications.length} {L("条通知", "notifications")}
                </small>
              </span>
              <Icon iconName={isExpanded ? "IoChevronUp" : "IoChevronDown"} />
            </button>
            {#if isExpanded}
              <div class="notification-group-items">
                {#each group.notifications as notification (notification.id)}
                  <Notification {notification} grouped />
                {/each}
              </div>
            {:else}
              <Notification notification={latest} grouped />
            {/if}
          </section>
        {/if}
      {/each}
    </div>
  {/if}

  <footer class="aevora-footer">
    <button type="button" class="aevora-link" onclick={handleOpenSettings}>
      {L("通知设置", "Notification settings")}
    </button>
    {#if globalState.notifications.length > 0}
      <span class="aevora-panel-subtitle">
        {globalState.notifications.length} {L("条", "items")}
      </span>
    {/if}
  </footer>
</div>

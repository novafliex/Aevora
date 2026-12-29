<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import type {
    AppNotification,
    ToastActionActivationType,
    ToastActionsChild,
    ToastBindingChild,
    ToastImage,
  } from "@seelen-ui/lib/types";
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import FileIcon from "libs/ui/svelte/components/Icon/FileIcon.svelte";
  import moment from "moment";

  interface Props {
    notification: AppNotification;
    grouped?: boolean;
    onClose?: () => void;
  }

  let { notification, grouped = false, onClose }: Props = $props();

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let inputData = $state<Record<string, string>>({});
  let actionError = $state<string | null>(null);
  let closing = $state(false);

  const toastContent = $derived(splitToastContent(notification));
  const logoImage = $derived(toastContent.logoImage);
  const heroImage = $derived(toastContent.heroImage);
  const body = $derived(toastContent.body);
  const actions = $derived(toastContent.actions);

  function handleInputChange(key: string, value: string) {
    inputData = { ...inputData, [key]: value };
  }

  async function handleAction(args: string, method: ToastActionActivationType) {
    actionError = null;
    try {
      await invoke(SeelenCommand.ActivateNotification, {
        id: notification.id,
        umid: notification.appUmid,
        args,
        activationType: method,
        inputData,
      });
    } catch (error) {
      console.error("Failed to handle notification action:", error);
      actionError = error instanceof Error ? error.message : String(error);
    }
  }

  async function handleClose(e: MouseEvent) {
    e.stopPropagation();
    if (closing) return;
    closing = true;
    actionError = null;
    try {
      await invoke(SeelenCommand.NotificationsClose, { id: notification.id });
      onClose?.();
    } catch (error) {
      console.error("Failed to close notification:", error);
      actionError = error instanceof Error ? error.message : String(error);
    } finally {
      closing = false;
    }
  }

  function handleNotificationClick() {
    void handleAction(notification.content["@launch"] ?? "", notification.content["@activationType"]);
  }

  function splitToastContent(notification: AppNotification) {
    const toast = notification.content;
    const template = toast.visual.binding["@template"];
    const actions = toast.actions?.$value || [];

    let logoImage: ToastImage | null = null;
    let heroImage: ToastImage | null = null;
    const body: ToastBindingChild[] = [];

    for (const entry of toast.visual.binding.$value) {
      if ("image" in entry) {
        if (
          entry.image["@placement"] === "AppLogoOverride" ||
          (!entry.image["@placement"] && !logoImage && template.startsWith("ToastImageAndText"))
        ) {
          logoImage = entry.image;
          continue;
        }

        if (entry.image["@placement"] === "Hero") {
          heroImage = entry.image;
          continue;
        }
      }
      body.push(entry);
    }

    return { logoImage, heroImage, body, actions };
  }
</script>

<div
  class="notification"
  class:notification-grouped={grouped}
  role="button"
  tabindex="0"
  onclick={handleNotificationClick}
  onkeydown={(e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleNotificationClick();
    }
  }}
>
  <header class="notification-header">
    {#if !grouped}
      <FileIcon class="notification-app-icon" umid={notification.appUmid} />
      <span class="notification-app-name">{notification.appName}</span>
    {/if}
    <time class="notification-time">{moment(notification.date).fromNow()}</time>
    <button
      type="button"
      class="aevora-icon-button notification-close"
      aria-label={L("清除通知", "Clear notification")}
      title={L("清除通知", "Clear notification")}
      disabled={closing}
      onclick={handleClose}
    >
      <Icon iconName="IoClose" />
    </button>
  </header>

  <div class="notification-body">
    {#if logoImage && logoImage["@src"]}
      <img
        src={logoImage["@src"]}
        alt={logoImage["@alt"] || ""}
        class="notification-logo"
        class:notification-logo-circle={logoImage["@hint-crop"] === "Circle"}
      />
    {/if}

    <div class="notification-text">
      {#each body as entry, index (index)}
        {#if "text" in entry}
          <p>{entry.text.$value}</p>
        {:else if "image" in entry && entry.image["@src"]}
          {#if entry.image["@placement"] !== "AppLogoOverride" && entry.image["@placement"] !== "Hero"}
            <img class="notification-inline-image" src={entry.image["@src"]} alt={entry.image["@alt"] || ""} />
          {/if}
        {:else if "group" in entry}
          <div class="notification-group-content">
            {#each entry.group.subgroup as subgroup, subIndex (subIndex)}
              <div class="notification-subgroup">
                {#each subgroup.$value as subEntry, subEntryIndex (subEntryIndex)}
                  {#if "text" in subEntry}
                    <p>{subEntry.text.$value}</p>
                  {:else if "image" in subEntry && subEntry.image["@src"]}
                    <img class="notification-inline-image" src={subEntry.image["@src"]} alt={subEntry.image["@alt"] || ""} />
                  {/if}
                {/each}
              </div>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
  </div>

  {#if heroImage && heroImage["@src"]}
    <img class="notification-hero" src={heroImage["@src"]} alt={heroImage["@alt"] || ""} />
  {/if}

  {#if actions.length > 0}
    <div class="notification-actions">
      {#each actions as entry, index (index)}
        {#if "input" in entry}
          {@const input = entry.input}
          {#if input["@type"] === "Text"}
            <input
              type="text"
              class="aevora-input"
              placeholder={input["@placeHolderContent"] || ""}
              value={inputData[input["@id"]] || ""}
              onclick={(e) => e.stopPropagation()}
              oninput={(e) => handleInputChange(input["@id"], e.currentTarget.value)}
            />
          {:else if input["@type"] === "Selection"}
            <select
              class="aevora-select"
              value={inputData[input["@id"]]}
              onclick={(e) => e.stopPropagation()}
              onchange={(e) => handleInputChange(input["@id"], e.currentTarget.value)}
              aria-label={input["@placeHolderContent"] || L("选择", "Select")}
            >
              {#each input.selection as opt}
                <option value={opt["@id"]}>{opt["@content"]}</option>
              {/each}
            </select>
          {/if}
        {:else if "action" in entry}
          {@const action = entry.action}
          {#if action["@placement"] !== "ContextMenu"}
            <button
              type="button"
              class="aevora-button"
              title={action["@hint-toolTip"] || ""}
              onclick={(e) => {
                e.stopPropagation();
                void handleAction(action["@arguments"], action["@activationType"]);
              }}
            >
              {action["@content"]}
            </button>
          {/if}
        {/if}
      {/each}
    </div>
  {/if}

  {#if actionError}
    <div class="aevora-error" role="alert">{actionError}</div>
  {/if}
</div>

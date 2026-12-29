<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import type { WidgetId } from "@seelen-ui/lib/types";
  import { RadioDeviceKind } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { state as appState } from "../state.svelte";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let pending = $state(false);
  let error = $state<string | null>(null);

  const radio = $derived(appState.wifiRadio);
  const enabled = $derived(radio?.isEnabled ?? false);
  const status = $derived.by(() => {
    if (!radio) return L("不可用", "Unavailable");
    if (!enabled) return L("已关闭", "Off");
    if (appState.connectedWifi) return appState.connectedWifi;
    if (appState.online) return L("已连接", "Connected");
    return L("未连接", "Not connected");
  });

  async function toggle() {
    if (!radio || pending) return;
    pending = true;
    error = null;
    try {
      await invoke(SeelenCommand.SetRadioState, {
        kind: RadioDeviceKind.WiFi,
        enabled: !enabled,
      });
    } catch (cause) {
      console.error(cause);
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      pending = false;
    }
  }

  async function openDetails() {
    error = null;
    try {
      await invoke(SeelenCommand.TriggerWidget, {
        payload: { id: "@seelen/network-popup" as WidgetId },
      });
      await Widget.getCurrent().hide().catch(() => {});
    } catch (cause) {
      console.error(cause);
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }
</script>

{#if radio}
  <div class="aevora-card qs-primary-card" data-active={enabled}>
    <button
      type="button"
      class="qs-primary-main"
      aria-pressed={enabled}
      disabled={pending}
      onclick={toggle}
      title={enabled ? L("关闭 Wi-Fi", "Turn Wi-Fi off") : L("开启 Wi-Fi", "Turn Wi-Fi on")}
    >
      <span class="qs-primary-icon" data-active={enabled}>
        <Icon iconName={enabled ? "LuWifi" : "LuWifiOff"} />
      </span>
      <span class="qs-primary-text">
        <strong>Wi-Fi</strong>
        <small>{status}</small>
      </span>
    </button>
    <button
      type="button"
      class="aevora-icon-button qs-primary-detail"
      aria-label={L("查看 Wi-Fi 网络", "Show Wi-Fi networks")}
      title={L("查看 Wi-Fi 网络", "Show Wi-Fi networks")}
      onclick={openDetails}
    >
      <Icon iconName="TbChevronRight" />
    </button>
  </div>
  {#if error}
    <div class="aevora-error qs-card-error" role="alert">{error}</div>
  {/if}
{/if}

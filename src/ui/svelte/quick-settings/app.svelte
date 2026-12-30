<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import type { WidgetId } from "@seelen-ui/lib/types";
  import { HotspotState, NotificationsMode } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import Toggle from "libs/ui/svelte/popover/Toggle.svelte";
  import EmptyState from "libs/ui/svelte/popover/EmptyState.svelte";
  import WifiCard from "./components/WifiCard.svelte";
  import BluetoothCard from "./components/BluetoothCard.svelte";
  import QuickToggle from "./components/QuickToggle.svelte";
  import BrightnessControl from "./components/BrightnessControl.svelte";
  import MediaDevices from "./components/MediaDevices.svelte";
  import PowerStatus from "./components/PowerStatus.svelte";
  import { QUICK_ITEM_DEFINITIONS, quickSettingsConfig, type QuickItemId } from "./config.svelte";
  import { state as appState } from "./state.svelte";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  type View = "main" | "brightness" | "battery" | "customize";
  let view = $state<View>("main");
  let pending = $state<string | null>(null);
  let actionError = $state<string | null>(null);

  const hdrMonitors = $derived(
    appState.monitors.filter((monitor) => monitor.hdr !== null && monitor.hdr !== undefined),
  );
  const hdrEnabled = $derived(hdrMonitors.length > 0 && hdrMonitors.every((monitor) => monitor.hdr));

  Widget.getCurrent().onTrigger(({ customArgs }) => {
    view = customArgs?.view === "battery" ? "battery" : "main";
  });

  $effect(() => {
    Widget.getCurrent().ready();
  });

  function itemLabel(id: QuickItemId): string {
    const definition = QUICK_ITEM_DEFINITIONS[id];
    return isZh ? definition.zh : definition.en;
  }

  async function run(key: string, action: () => Promise<unknown>) {
    if (pending) return;
    pending = key;
    actionError = null;
    try {
      await action();
    } catch (error) {
      console.error(error);
      actionError = error instanceof Error ? error.message : String(error);
    } finally {
      pending = null;
    }
  }

  function toggleDarkMode() {
    void run("darkMode", () =>
      invoke(SeelenCommand.SystemSetDarkMode, { enabled: !appState.darkMode }),
    );
  }

  function toggleDnd() {
    void run("dnd", () =>
      invoke(SeelenCommand.SetNotificationsMode, {
        mode: appState.dndActive ? NotificationsMode.All : NotificationsMode.PriorityOnly,
      }),
    );
  }

  function toggleHotspot() {
    if (!appState.hotspot) return;
    void run("hotspot", () =>
      invoke(SeelenCommand.SetNetworkHotspotState, {
        enabled: appState.hotspot!.state !== HotspotState.on,
      }),
    );
  }

  function toggleHdr() {
    if (hdrMonitors.length === 0) return;
    const next = !hdrEnabled;
    void run("hdr", () =>
      Promise.all(
        hdrMonitors.map((monitor) =>
          invoke(SeelenCommand.SetMonitorHdr, { id: monitor.id, state: next }),
        ),
      ),
    );
  }

  function openAirplaneSettings() {
    void run("airplane", () =>
      invoke(SeelenCommand.OpenFile, { path: "ms-settings:network-airplanemode" }),
    );
  }

  async function openAppSettings() {
    actionError = null;
    try {
      await invoke(SeelenCommand.TriggerWidget, {
        payload: {
          id: "@seelen/settings" as WidgetId,
          customArgs: { route: "/interaction#quick-controls" },
        },
      });
      await Widget.getCurrent().hide().catch(() => {});
    } catch (error) {
      console.error(error);
      actionError = error instanceof Error ? error.message : String(error);
    }
  }

  async function openPowerMenu() {
    actionError = null;
    try {
      await invoke(SeelenCommand.TriggerWidget, {
        payload: { id: "@seelen/power-menu" as WidgetId },
      });
      await Widget.getCurrent().hide().catch(() => {});
    } catch (error) {
      console.error(error);
      actionError = error instanceof Error ? error.message : String(error);
    }
  }
</script>

<div class={["slu-std-popover", "quick-settings", "aevora-panel-stack"]}>
  {#if view === "main"}
    <header class="aevora-panel-header">
      <h2 class="aevora-panel-title">{L("控制中心", "Control Center")}</h2>
      <button
        type="button"
        class="aevora-icon-button"
        aria-label={L("电源菜单", "Power menu")}
        title={L("电源菜单", "Power menu")}
        onclick={openPowerMenu}
      >
        <Icon iconName="IoPower" />
      </button>
      <button
        type="button"
        class="aevora-icon-button"
        aria-label={L("打开设置中心快捷控制", "Open Quick Controls settings")}
        title={L("设置中心 · 快捷控制", "Settings · Quick Controls")}
        onclick={openAppSettings}
      >
        <Icon iconName="RiSettings4Fill" />
      </button>
    </header>

    {#if actionError}
      <div class="aevora-error" role="alert">{actionError}</div>
    {/if}

    {#if quickSettingsConfig.visibleItems.length === 0}
      <EmptyState
        icon="TbAdjustmentsHorizontal"
        title={L("控制中心暂无快捷功能", "No quick controls enabled")}
        description={L("在自定义中开启需要的功能，默认配置随时可以恢复。", "Enable the controls you need in Customize; the default set can be restored anytime.")}
      />
    {:else}
      <div class="qs-grid">
        {#each quickSettingsConfig.visibleItems as id (id)}
          {#if id === "wifi"}
            <div class="qs-cell" data-kind="primary"><WifiCard /></div>
          {:else if id === "bluetooth"}
            <div class="qs-cell" data-kind="primary"><BluetoothCard /></div>
          {:else if id === "darkMode"}
            <div class="qs-cell" data-kind="toggle">
              <QuickToggle
                icon={appState.darkMode ? "IoMoon" : "IoSunny"}
                label={itemLabel(id)}
                active={appState.darkMode}
                disabled={pending !== null}
                title={L("切换 Windows 深色模式", "Toggle Windows dark mode")}
                onclick={toggleDarkMode}
              />
            </div>
          {:else if id === "dnd"}
            <div class="qs-cell" data-kind="toggle">
              <QuickToggle
                icon={appState.dndActive ? "IoMoon" : "IoMoonOutline"}
                label={itemLabel(id)}
                active={appState.dndActive}
                disabled={pending !== null}
                title={L("切换 Windows 勿扰模式", "Toggle Windows do not disturb")}
                onclick={toggleDnd}
              />
            </div>
          {:else if id === "brightness"}
            <div class="qs-cell" data-kind="slider">
              <BrightnessControl onDetail={() => (view = "brightness")} />
            </div>
          {:else if id === "volume"}
            <div class="qs-cell" data-kind="slider"><MediaDevices /></div>
          {:else if id === "battery"}
            <div class="qs-cell" data-kind="battery">
              <PowerStatus onDetail={() => (view = "battery")} />
            </div>
          {:else if id === "hotspot"}
            <div class="qs-cell" data-kind="toggle">
              <QuickToggle
                icon="MdWifiTethering"
                label={appState.hotspot ? itemLabel(id) : `${itemLabel(id)} · ${L("不可用", "Unavailable")}`}
                active={appState.hotspot?.state === HotspotState.on}
                disabled={!appState.hotspot || appState.hotspot.state === HotspotState.inTransition || pending !== null}
                title={appState.hotspot ? L("切换移动热点", "Toggle mobile hotspot") : L("此设备不支持移动热点", "Mobile hotspot is not supported on this device")}
                onclick={toggleHotspot}
              />
            </div>
          {:else if id === "hdr"}
            <div class="qs-cell" data-kind="toggle">
              <QuickToggle
                icon="TbHdr"
                label={hdrMonitors.length > 0 ? itemLabel(id) : `${itemLabel(id)} · ${L("不可用", "Unavailable")}`}
                active={hdrEnabled}
                disabled={hdrMonitors.length === 0 || pending !== null}
                title={hdrMonitors.length > 0 ? L("切换所有支持显示器 HDR", "Toggle HDR on supported displays") : L("当前显示器不支持 HDR", "No HDR-capable display detected")}
                onclick={toggleHdr}
              />
            </div>
          {:else if id === "airplane"}
            <div class="qs-cell" data-kind="toggle">
              <QuickToggle
                icon="TbPlane"
                label={
                  id === "airplane"
                    ? L("飞行模式设置", "Airplane settings")
                    : itemLabel(id)
                }
                title={L("打开 Windows 飞行模式设置（系统接口不提供直接切换）", "Open Windows airplane mode settings (no direct toggle API)")}
                onclick={openAirplaneSettings}
              />
            </div>
          {/if}
        {/each}
      </div>
    {/if}

    {#if quickSettingsConfig.readError}
      <div class="aevora-error" role="alert">
        {L("控制中心配置无法读取，原文件已保留。", "Control Center configuration could not be read; the original file is preserved.")}
        <button type="button" class="aevora-link" onclick={() => quickSettingsConfig.retryRead()}>{L("重试", "Retry")}</button>
      </div>
    {:else if quickSettingsConfig.saveError}
      <div class="aevora-error" role="alert">
        {L("控制中心配置未保存。", "Control Center configuration was not saved.")}
        <button type="button" class="aevora-link" onclick={() => quickSettingsConfig.retrySave()}>{L("重试", "Retry")}</button>
      </div>
    {/if}

    <footer class="aevora-footer">
      <button type="button" class="aevora-link qs-footer-link" onclick={() => (view = "customize")}>
        <Icon iconName="TbAdjustmentsHorizontal" />
        {L("自定义快捷功能", "Customize quick controls")}
      </button>
      {#if quickSettingsConfig.saving}
        <span class="aevora-panel-subtitle">{L("保存中…", "Saving…")}</span>
      {/if}
    </footer>
  {:else if view === "brightness"}
    <header class="aevora-panel-header">
      <button type="button" class="aevora-icon-button" aria-label={L("返回", "Back")} onclick={() => (view = "main")}>
        <Icon iconName="TbArrowLeft" />
      </button>
      <h2 class="aevora-panel-title">{L("显示器亮度", "Display brightness")}</h2>
    </header>
    <BrightnessControl detail />
  {:else if view === "battery"}
    <header class="aevora-panel-header">
      <button type="button" class="aevora-icon-button" aria-label={L("返回", "Back")} onclick={() => (view = "main")}>
        <Icon iconName="TbArrowLeft" />
      </button>
      <h2 class="aevora-panel-title">{L("电池与电源", "Battery & power")}</h2>
    </header>
    <PowerStatus detail />
  {:else if view === "customize"}
    <header class="aevora-panel-header">
      <button type="button" class="aevora-icon-button" aria-label={L("返回", "Back")} onclick={() => (view = "main")}>
        <Icon iconName="TbArrowLeft" />
      </button>
      <h2 class="aevora-panel-title">{L("自定义快捷功能", "Customize quick controls")}</h2>
    </header>

    {#if quickSettingsConfig.readError}
      <div class="aevora-error" role="alert">
        {L("配置无法读取，原文件已保留。", "Configuration could not be read; the original file is preserved.")}
        <button type="button" class="aevora-link" onclick={() => quickSettingsConfig.retryRead()}>{L("重试", "Retry")}</button>
      </div>
    {:else}
      <div class="aevora-panel-stack qs-customize">
        {#each quickSettingsConfig.items as item, index (item.id)}
          <div class="aevora-list-row qs-customize-row">
            <span class="aevora-list-text">
              <span class="aevora-list-title">{itemLabel(item.id)}</span>
              {#if QUICK_ITEM_DEFINITIONS[item.id].optional}
                <span class="aevora-list-subtitle">{L("可选功能", "Optional")}</span>
              {/if}
            </span>
            <Toggle
              checked={item.enabled}
              label={`${L("显示", "Show")} ${itemLabel(item.id)}`}
              disabled={!quickSettingsConfig.editable}
              onchange={(enabled) => quickSettingsConfig.setEnabled(item.id, enabled)}
            />
            <div class="qs-customize-actions">
              <button
                type="button"
                class="aevora-icon-button"
                aria-label={L("上移", "Move up")}
                title={L("上移", "Move up")}
                disabled={!quickSettingsConfig.editable || index === 0}
                onclick={() => quickSettingsConfig.move(item.id, -1)}
              >
                <Icon iconName="AiOutlineArrowUp" />
              </button>
              <button
                type="button"
                class="aevora-icon-button"
                aria-label={L("下移", "Move down")}
                title={L("下移", "Move down")}
                disabled={!quickSettingsConfig.editable || index === quickSettingsConfig.items.length - 1}
                onclick={() => quickSettingsConfig.move(item.id, 1)}
              >
                <Icon iconName="AiOutlineArrowDown" />
              </button>
            </div>
          </div>
        {/each}
      </div>

      {#if quickSettingsConfig.saveError}
        <div class="aevora-error" role="alert">
          {L("配置未保存。", "Configuration was not saved.")}
          <button type="button" class="aevora-link" onclick={() => quickSettingsConfig.retrySave()}>{L("重试", "Retry")}</button>
        </div>
      {/if}

      <button
        type="button"
        class="aevora-button"
        disabled={!quickSettingsConfig.editable}
        onclick={() => quickSettingsConfig.reset()}
      >
        {L("恢复默认快捷功能", "Reset quick controls")}
      </button>
    {/if}
  {/if}
</div>

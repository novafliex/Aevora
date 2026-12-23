<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import type { WidgetId } from "@seelen-ui/lib/types";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import BrightnessControl from "./components/BrightnessControl.svelte";
  import MediaDevices from "./components/MediaDevices.svelte";
  import RadioButtons from "./components/RadioButtons.svelte";
  import PowerStatus from "./components/PowerStatus.svelte";
  import SystemLinks from "./components/SystemLinks.svelte";
  import { QUICK_SECTIONS, quickSettingsConfig, type QuickSection } from "./config.svelte";
  import { t } from "./i18n";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let customizing = $state(false);

  function sectionLabel(section: QuickSection): string {
    switch (section) {
      case "toggles":
        return L("快捷开关", "Quick toggles");
      case "brightness":
        return $t("brightness");
      case "audio":
        return L("音量与输出设备", "Volume & output");
      case "battery":
        return $t("power");
      case "links":
        return L("系统快捷入口", "System shortcuts");
    }
  }

  function sectionIcon(section: QuickSection): string {
    switch (section) {
      case "toggles":
        return "TbToggleLeft";
      case "brightness":
        return "TbBrightnessUp";
      case "audio":
        return "IoVolumeHighOutline";
      case "battery":
        return "PiBatteryMediumFill";
      case "links":
        return "MdSettings";
    }
  }

  function openAppSettings() {
    invoke(SeelenCommand.TriggerWidget, {
      payload: { id: "@seelen/settings" as WidgetId },
    });
  }

  function openPowerMenu() {
    invoke(SeelenCommand.TriggerWidget, {
      payload: { id: "@seelen/power-menu" as WidgetId },
    });
  }

  $effect(() => {
    Widget.getCurrent().ready();
  });
</script>

<div class={["slu-std-popover", "quick-settings"]}>
  {#if customizing}
    <div class="qs-customize">
      <div class="qs-customize-title">{L("自定义控制中心", "Customize Control Center")}</div>
      {#each quickSettingsConfig.order as section (section)}
        <div class="qs-customize-row">
          <label>
            <input
              type="checkbox"
              checked={quickSettingsConfig.isEnabled(section)}
              onchange={() => quickSettingsConfig.toggle(section)}
            />
            <span>{sectionLabel(section)}</span>
          </label>
          <div class="qs-customize-actions">
            <button
              data-skin="transparent"
              onclick={() => quickSettingsConfig.move(section, -1)}
              disabled={quickSettingsConfig.order.indexOf(section) === 0}
              title={L("上移", "Move up")}
            >
              <Icon iconName="AiOutlineArrowUp" />
            </button>
            <button
              data-skin="transparent"
              onclick={() => quickSettingsConfig.move(section, 1)}
              disabled={quickSettingsConfig.order.indexOf(section) === QUICK_SECTIONS.length - 1}
              title={L("下移", "Move down")}
            >
              <Icon iconName="AiOutlineArrowDown" />
            </button>
          </div>
        </div>
      {/each}
      <button class="qs-reset-button" data-skin="default" onclick={() => quickSettingsConfig.reset()}>
        {L("恢复默认排列", "Reset layout")}
      </button>
    </div>
  {:else}
    {#each quickSettingsConfig.visibleSections as section (section)}
      {#if section === "toggles"}
        <RadioButtons />
      {:else if section === "brightness"}
        <BrightnessControl />
      {:else if section === "audio"}
        <MediaDevices />
      {:else if section === "battery"}
        <PowerStatus />
      {:else if section === "links"}
        <SystemLinks />
      {/if}
    {/each}
    {#if quickSettingsConfig.visibleSections.length === 0}
      <div class="qs-empty">
        {L("控制中心暂无启用项，点击下方自定义按钮开启功能。", "Nothing enabled. Use Customize to enable features.")}
      </div>
    {/if}
  {/if}

  <div class="quick-settings-footer">
    <button
      data-skin="transparent"
      onclick={() => (customizing = !customizing)}
      title={customizing ? L("完成", "Done") : L("自定义控制中心", "Customize Control Center")}
    >
      <Icon iconName={customizing ? "MdCheck" : "TbAdjustmentsHorizontal"} />
    </button>

    {#if !customizing}
      <button data-skin="transparent" onclick={openAppSettings} title={$t("app_settings")}>
        <Icon iconName="RiSettings4Fill" />
      </button>

      <button data-skin="transparent" onclick={openPowerMenu} title={$t("power")}>
        <Icon iconName="IoPower" />
      </button>
    {/if}
  </div>
</div>

<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let errorMessage = $state<string | null>(null);

  const links = [
    {
      id: "quiet",
      icon: "IoNotifications",
      label: L("勿扰模式", "Do not disturb"),
      uri: "ms-settings:notifications",
    },
    {
      id: "airplane",
      icon: "TbPlane",
      label: L("飞行模式", "Airplane mode"),
      uri: "ms-settings:network-airplanemode",
    },
    {
      id: "nightlight",
      icon: "MdOutlineNightlight",
      label: L("夜间模式", "Night light"),
      uri: "ms-settings:nightlight",
    },
    {
      id: "display",
      icon: "TbDeviceDesktop",
      label: L("显示设置", "Display"),
      uri: "ms-settings:display",
    },
    {
      id: "windows",
      icon: "MdSettings",
      label: L("系统设置", "Windows settings"),
      uri: "ms-settings:",
    },
  ];

  async function open(uri: string) {
    errorMessage = null;
    try {
      await invoke(SeelenCommand.OpenFile, { path: uri });
    } catch (error) {
      errorMessage = `${L("无法打开系统设置", "Failed to open settings")}: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
</script>

<div class="qs-links">
  {#each links as link (link.id)}
    <button class="qs-link-button" data-skin="default" onclick={() => open(link.uri)} title={link.label}>
      <Icon iconName={link.icon as any} />
      <span>{link.label}</span>
    </button>
  {/each}
</div>

{#if errorMessage}
  <div class="qs-error" role="alert">{errorMessage}</div>
{/if}

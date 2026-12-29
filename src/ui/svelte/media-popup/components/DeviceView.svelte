<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { FileIcon } from "libs/ui/svelte/components/Icon";
  import VolumeControl from "./VolumeControl.svelte";
  import { groupSessionsByApp } from "../mixer";
  import { globalState } from "../state.svelte";
  import { shouldSwitchOutput, switchOutputRoles } from "../../quick-settings/outputSwitch.ts";

  interface Props {
    onBack: () => void;
  }

  let { onBack }: Props = $props();

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let switching = $state(false);
  let error = $state<string | null>(null);

  const device = $derived(globalState.selectedDevice);
  const sessions = $derived(groupSessionsByApp(device?.sessions ?? []));

  const iconName = $derived(device?.type === "input" ? "IoMicOutline" : "IoVolumeHighOutline");
  const mutedIconName = $derived(
    device?.type === "input" ? "IoMicOffOutline" : "IoVolumeMuteOutline",
  );

  async function selectOutput(id: string) {
    const previous = globalState.defaultOutput?.id;
    if (!shouldSwitchOutput(id, previous, switching)) return;
    switching = true;
    error = null;
    try {
      await switchOutputRoles(id, previous, (deviceId, role) =>
        invoke(SeelenCommand.MediaSetDefaultDevice, { id: deviceId, role }),
      );
      globalState.selectedDeviceId = id;
    } catch (cause) {
      console.error(cause);
      error = L("切换输出设备失败", "Output device switch failed") + `: ${cause instanceof Error ? cause.message : String(cause)}`;
    } finally {
      switching = false;
    }
  }

  function chooseDevice(id: string, type: string) {
    if (type === "input") {
      globalState.selectedDeviceId = id;
      return;
    }
    void selectOutput(id);
  }

  function openDeviceSettings() {
    if (device) {
      invoke(SeelenCommand.OpenFile, {
        path: `ms-settings:sound-properties?endpointId=${device.id}`,
      }).catch(console.error);
    } else {
      invoke(SeelenCommand.OpenFile, { path: "ms-settings:sound" }).catch(console.error);
    }
  }
</script>

<div class="media-device-view aevora-panel-stack">
  <header class="aevora-panel-header">
    <button type="button" class="aevora-icon-button" aria-label={L("返回", "Back")} onclick={onBack}>
      <Icon iconName="IoArrowBack" />
    </button>
    <h2 class="aevora-panel-title">{L("声音与设备", "Sound & devices")}</h2>
  </header>

  {#if error}
    <div class="aevora-error" role="alert">{error}</div>
  {/if}

  <div class="aevora-scroll media-device-scroll">
    {#if globalState.outputs.length > 0}
      <h3 class="aevora-section-label">{L("输出设备", "Output devices")}</h3>
      <div class="aevora-list">
        {#each globalState.outputs as output (output.id)}
          <button
            type="button"
            class="aevora-list-row"
            data-selected={output.id === globalState.defaultOutput?.id}
            disabled={switching}
            onclick={() => chooseDevice(output.id, output.type)}
          >
            <span class="aevora-list-icon" data-active={output.id === globalState.defaultOutput?.id}>
              <Icon iconName={output.muted ? "IoVolumeMuteOutline" : "IoVolumeHighOutline"} />
            </span>
            <span class="aevora-list-text">
              <span class="aevora-list-title" title={output.name}>{output.name}</span>
              {#if output.id === globalState.defaultOutput?.id}
                <span class="aevora-list-subtitle">{L("当前默认输出", "Current default output")}</span>
              {/if}
            </span>
            {#if output.id === globalState.defaultOutput?.id}
              <span class="aevora-list-trailing"><Icon iconName="TbCheck" /></span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}

    {#if globalState.inputs.length > 0}
      <h3 class="aevora-section-label">{L("输入设备", "Input devices")}</h3>
      <div class="aevora-list">
        {#each globalState.inputs as input (input.id)}
          <button
            type="button"
            class="aevora-list-row"
            data-selected={input.id === globalState.selectedDeviceId}
            onclick={() => chooseDevice(input.id, input.type)}
          >
            <span class="aevora-list-icon" data-active={input.id === globalState.defaultInput?.id}>
              <Icon iconName={input.muted ? "IoMicOffOutline" : "IoMicOutline"} />
            </span>
            <span class="aevora-list-text">
              <span class="aevora-list-title" title={input.name}>{input.name}</span>
              {#if input.id === globalState.defaultInput?.id}
                <span class="aevora-list-subtitle">{L("当前默认输入", "Current default input")}</span>
              {/if}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  {#if device}
    <hr class="aevora-hairline" />

    <section class="media-selected-device" aria-label={L("设备音量", "Device volume")}>
      <div class="media-selected-head">
        <span class="aevora-list-title" title={device.name}>{device.name}</span>
        <span class="aevora-panel-subtitle">{L("音量", "Volume")}</span>
      </div>
      <VolumeControl
        deviceId={device.id}
        value={device.volume}
        icon={iconName}
        mutedIcon={mutedIconName}
        muted={device.muted}
        withPercentage
      />

      {#if device.type !== "input" && sessions.length > 0}
        <h3 class="aevora-section-label">{L("应用音量", "App volume")}</h3>
        <div class="media-device-mixer">
          {#each sessions as channel (channel.appId)}
            <div class="media-device-mixer-entry">
              <div class="media-device-mixer-entry-icon">
                {#if channel.isSystem}
                  <Icon iconName="BsSpeaker" />
                {:else}
                  <FileIcon path={channel.iconPath} />
                {/if}
              </div>
              <VolumeControl
                value={channel.volume}
                deviceId={device.id}
                sessionName={channel.isSystem ? L("系统声音", "System sounds") : channel.name}
                sessionId={channel.sessionId}
                icon={channel.muted ? mutedIconName : iconName}
                mutedIcon={mutedIconName}
                muted={channel.muted}
              />
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  <footer class="aevora-footer">
    <button type="button" class="aevora-link" onclick={openDeviceSettings}>
      {L("打开 Windows 声音设置", "Open Windows sound settings")}
    </button>
  </footer>
</div>

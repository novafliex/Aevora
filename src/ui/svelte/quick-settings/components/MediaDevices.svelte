<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { state as appState } from "../state.svelte";
  import { throttle } from "lodash";
  import { t } from "../i18n";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let defaultOutput = $derived(appState.mediaOutputs.find((d) => d.isDefaultMultimedia));
  let defaultInput = $derived(appState.mediaInputs.find((d) => d.isDefaultMultimedia));

  let outputVolume = $state(0);
  let inputVolume = $state(0);
  let errorMessage = $state<string | null>(null);
  let switching = $state(false);
  let pendingOutputId = $state<string | null>(null);
  let switchGeneration = $state(0);

  $effect(() => {
    outputVolume = Math.round((defaultOutput?.volume ?? 0) * 100);
  });

  $effect(() => {
    inputVolume = Math.round((defaultInput?.volume ?? 0) * 100);
  });

  const setVolumeThrottled = throttle((deviceId: string, level: number) => {
    invoke(SeelenCommand.SetVolumeLevel, {
      deviceId,
      sessionId: null,
      level,
    }).catch((error) => {
      console.error(error);
      errorMessage = L("音量调节失败", "Volume change failed") + `: ${error instanceof Error ? error.message : String(error)}`;
    });
  }, 100);

  async function toggleMute(deviceId: string) {
    try {
      errorMessage = null;
      await invoke(SeelenCommand.MediaToggleMute, { deviceId, sessionId: null });
    } catch (error) {
      console.error(error);
      errorMessage = L("静音切换失败", "Mute toggle failed") + `: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  async function selectOutput(id: string) {
    if (!id || pendingOutputId === id) return;
    const previous = defaultOutput?.id;
    switching = true;
    errorMessage = null;
    try {
      await invoke(SeelenCommand.MediaSetDefaultDevice, { id, role: "multimedia" });
      await invoke(SeelenCommand.MediaSetDefaultDevice, { id, role: "console" });
    } catch (error) {
      console.error(error);
      errorMessage = L("切换输出设备失败", "Output device switch failed") + `: ${error instanceof Error ? error.message : String(error)}`;
      // keep the select showing the actual default device after a failed switch
      if (previous) await invoke(SeelenCommand.MediaSetDefaultDevice, { id: previous, role: "multimedia" }).catch(() => {});
    } finally {
      switching = false;
      pendingOutputId = null;
      switchGeneration += 1;
    }
  }
</script>

{#if defaultInput || defaultOutput}
  <span class="quick-settings-label">{$t("default_multimedia_volume")}</span>
{/if}

{#if defaultOutput}
  {#if appState.mediaOutputs.length > 0}
    <div class="qs-output-device">
      <Icon iconName="IoVolumeHighOutline" />
      {#key `${defaultOutput.id}:${switchGeneration}`}
        <select
          value={defaultOutput.id}
          disabled={switching}
          onchange={(e) => {
            pendingOutputId = e.currentTarget.value;
            void selectOutput(pendingOutputId);
          }}
          title={L("输出设备", "Output device")}
          aria-label={L("输出设备", "Output device")}
        >
          {#each appState.mediaOutputs as device (device.id)}
            <option value={device.id}>{device.name}</option>
          {/each}
        </select>
      {/key}
    </div>
  {/if}
  <div class="quick-settings-item">
    <button data-skin="transparent" onclick={() => toggleMute(defaultOutput!.id)} title={L("静音", "Mute")}>
      <Icon iconName={defaultOutput.muted ? "IoVolumeMuteOutline" : "IoVolumeHighOutline"} />
    </button>
    <input
      type="range"
      data-skin="flat"
      value={outputVolume}
      oninput={(e) => {
        outputVolume = Number(e.currentTarget.value);
        errorMessage = null;
        setVolumeThrottled(defaultOutput!.id, outputVolume / 100);
      }}
      min={0}
      max={100}
      step={1}
      aria-label={L("系统音量", "System volume")}
    />
    <span class="quick-settings-percentage">{outputVolume}%</span>
  </div>
{/if}

{#if defaultInput}
  <div class="quick-settings-item">
    <button data-skin="transparent" onclick={() => toggleMute(defaultInput!.id)} title={L("麦克风静音", "Mute microphone")}>
      <Icon iconName={defaultInput.muted ? "BiMicrophoneOff" : "BiMicrophone"} />
    </button>
    <input
      type="range"
      data-skin="flat"
      value={inputVolume}
      oninput={(e) => {
        inputVolume = Number(e.currentTarget.value);
        errorMessage = null;
        setVolumeThrottled(defaultInput!.id, inputVolume / 100);
      }}
      min={0}
      max={100}
      step={1}
      aria-label={L("麦克风音量", "Microphone volume")}
    />
    <span class="quick-settings-percentage">{inputVolume}%</span>
  </div>
{/if}

{#if errorMessage}
  <div class="qs-error" role="alert">{errorMessage}</div>
{/if}

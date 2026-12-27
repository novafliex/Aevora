<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import { Icon } from "libs/ui/svelte/components/Icon";
  import { state as appState } from "../state.svelte";
  import { onDestroy } from "svelte";
  import { createControlWriter } from "libs/ui/svelte/utils/controlWriter.ts";
  import { shouldSwitchOutput, switchOutputRoles } from "../outputSwitch.ts";
  import { t } from "../i18n";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  let defaultOutput = $derived(appState.mediaOutputs.find((d) => d.isDefaultMultimedia));
  let defaultInput = $derived(appState.mediaInputs.find((d) => d.isDefaultMultimedia));

  let outputVolume = $state(0);
  let inputVolume = $state(0);
  let errorMessage = $state<string | null>(null);
  let switching = $state(false);
  let switchGeneration = $state(0);

  const writer = createControlWriter(100,
    (deviceId, level) => invoke(SeelenCommand.SetVolumeLevel, { deviceId, sessionId: null, level }),
    (deviceId, error) => {
      console.error(error);
      if (defaultOutput?.id === deviceId) outputVolume = Math.round(defaultOutput.volume * 100);
      if (defaultInput?.id === deviceId) inputVolume = Math.round(defaultInput.volume * 100);
      errorMessage = L("音量调节失败", "Volume change failed") + `: ${error instanceof Error ? error.message : String(error)}`;
    },
  );
  onDestroy(() => writer.flushAndDispose());

  $effect(() => {
    const actual = Math.round((defaultOutput?.volume ?? 0) * 100);
    if (!defaultOutput || !writer.isPending(defaultOutput.id)) outputVolume = actual;
  });

  $effect(() => {
    const actual = Math.round((defaultInput?.volume ?? 0) * 100);
    if (!defaultInput || !writer.isPending(defaultInput.id)) inputVolume = actual;
  });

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
    const previous = defaultOutput?.id;
    if (!shouldSwitchOutput(id, previous, switching)) return;
    switching = true;
    errorMessage = null;
    try {
      await switchOutputRoles(id, previous, (deviceId, role) =>
        invoke(SeelenCommand.MediaSetDefaultDevice, { id: deviceId, role }),
      );
    } catch (error) {
      console.error(error);
      errorMessage = L("切换输出设备失败", "Output device switch failed") + `: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      switching = false;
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
          onchange={(e) => { void selectOutput(e.currentTarget.value); }}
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
        writer.set(defaultOutput!.id, outputVolume / 100);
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
        writer.set(defaultInput!.id, inputVolume / 100);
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

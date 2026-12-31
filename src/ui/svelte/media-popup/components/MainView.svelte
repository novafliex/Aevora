<script lang="ts">
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import type { WidgetId } from "@seelen-ui/lib/types";
  import { emit, listen } from "@tauri-apps/api/event";
  import { onMount } from "svelte";
  import { activity } from "libs/ui/music/activity.svelte";
  import { loadPrefs, preferenceEvent, preferenceKey, preferenceRequestEvent, savePrefs, sessionIdentity, type MusicPrefs } from "libs/ui/music/policy";
  import { FileIcon, Icon } from "libs/ui/svelte/components/Icon";
  import EmptyState from "libs/ui/svelte/popover/EmptyState.svelte";
  import { globalState, setPlaybackClock } from "../state.svelte";
  import { pickActiveSession, uniqueMediaSessions } from "../mediaModel.ts";
  import VolumeControl from "./VolumeControl.svelte";
  import MediaPlayer from "./MediaPlayer.svelte";

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const screen = activity();
  let now = $state(Date.now());
  setPlaybackClock({
    get active() { return screen.active; },
    get now() { return now; },
  });

  let prefs = $state<MusicPrefs>(loadPrefs());
  let selectedKey = $state<string | null>(null);

  // The explicit switcher choice is cleared when that exact session disappears, so a
  // same-app replacement does not silently inherit the old selection.
  $effect(() => {
    const sessions = globalState.sessions;
    if (selectedKey && !sessions.some((s) => sessionIdentity(s) === selectedKey)) {
      selectedKey = null;
    }
  });

  const activeSession = $derived(pickActiveSession(globalState.sessions, prefs, selectedKey));
  const sessions = $derived(uniqueMediaSessions(globalState.sessions));
  const ticking = $derived(screen.active && !!activeSession?.playing);

  $effect(() => {
    if (!ticking) return;
    now = Date.now();
    const timer = setInterval(() => { now = Date.now(); }, 250);
    return () => clearInterval(timer);
  });

  onMount(() => {
    const update = (event: StorageEvent) => {
      if (event.key === preferenceKey) prefs = loadPrefs();
    };
    window.addEventListener("storage", update);
    const listener = listen<MusicPrefs>(preferenceEvent, ({ payload }) => {
      prefs = payload;
      savePrefs(prefs);
    });
    void listener.then(() => emit(preferenceRequestEvent));
    return () => {
      window.removeEventListener("storage", update);
      void listener.then((unlisten) => unlisten());
    };
  });

  function openDevices(id?: string) {
    globalState.selectedDeviceId = id ?? globalState.defaultOutput?.id ?? null;
    globalState.view = "devices";
  }

  async function openMediaSettings() {
    try {
      await invoke(SeelenCommand.TriggerWidget, {
        payload: {
          id: "@seelen/settings" as WidgetId,
          customArgs: { route: "/components#media-settings" },
        },
      });
      await Widget.getCurrent().hide().catch(() => {});
    } catch (error) {
      console.error("Failed to open media settings", error);
    }
  }
</script>

<div class="media-main-view aevora-panel-stack">
  {#if activeSession}
    {#if sessions.length > 1}
      <div class="media-session-switcher" role="tablist" aria-label={L("媒体会话", "Media sessions")}>
        {#each sessions as session (sessionIdentity(session))}
          <button
            type="button"
            role="tab"
            class="media-session-chip"
            aria-selected={sessionIdentity(session) === sessionIdentity(activeSession)}
            data-active={sessionIdentity(session) === sessionIdentity(activeSession)}
            title={`${session.owner.name} · ${session.title}`}
            onclick={() => (selectedKey = sessionIdentity(session))}
          >
            <FileIcon umid={session.umid} />
            <span class="aevora-truncate">{session.owner.name}</span>
          </button>
        {/each}
      </div>
    {/if}
    <MediaPlayer session={activeSession} />
  {/if}

  {#if globalState.defaultOutput}
    <section class="media-sound" aria-label={L("声音", "Sound")}>
      <button
        type="button"
        class="media-device-entry"
        title={globalState.defaultOutput.name}
        onclick={() => openDevices(globalState.defaultOutput!.id)}
      >
        <span class="media-device-icon"><Icon iconName="IoVolumeHighOutline" /></span>
        <span class="media-device-text">
          <strong class="aevora-truncate">{globalState.defaultOutput.name}</strong>
          <small>{L("当前输出设备", "Current output device")}</small>
        </span>
        <Icon iconName="TbChevronRight" />
      </button>

      <VolumeControl
        value={globalState.defaultOutput.volume}
        deviceId={globalState.defaultOutput.id}
        icon="IoVolumeHighOutline"
        mutedIcon="IoVolumeMuteOutline"
        muted={globalState.defaultOutput.muted}
      />
    </section>
  {:else}
    <EmptyState
      icon="TbVolumeOff"
      title={L("未检测到音频输出设备", "No audio output device")}
      description={L("连接扬声器或耳机后会自动出现在这里。", "Connect speakers or headphones and they will appear here automatically.")}
    />
  {/if}

  <footer class="aevora-footer">
    <button type="button" class="aevora-link media-settings-link" onclick={openMediaSettings}>
      <Icon iconName="MdSettings" />
      {L("媒体高级设置", "Media settings")}
    </button>
    <button
      type="button"
      class="aevora-link"
      onclick={() => invoke(SeelenCommand.OpenFile, { path: "ms-settings:sound" }).catch(console.error)}
    >
      {L("Windows 声音设置", "Windows sound")}
    </button>
  </footer>
</div>

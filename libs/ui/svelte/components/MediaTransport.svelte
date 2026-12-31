<script lang="ts">
  import { invoke, SeelenCommand } from "@seelen-ui/lib";
  import type { MediaPlayer } from "@seelen-ui/lib/types";
  import { Icon } from "./Icon/index.ts";
  import { t } from "../utils/i18n.ts";
  import { MediaCommand } from "libs/ui/utils/MediaCommand.ts";
  import { sessionCapabilities, sessionIdentity } from "libs/ui/music/policy";

  const commands = {
    previous: SeelenCommand.MediaPrev,
    togglePlayPause: SeelenCommand.MediaTogglePlayPause,
    next: SeelenCommand.MediaNext,
  } as const;

  let { session }: { session: MediaPlayer } = $props();
  const capabilities = $derived(sessionCapabilities(session));
  // players without a toggle command may still expose explicit play and pause; the
  // normalized capability snapshot already folds those in.
  const enabled = $derived({
    previous: capabilities.previous,
    togglePlayPause: capabilities.togglePlayPause,
    next: capabilities.next,
  });
  const zh = typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("zh");
  // Some locale files do not ship the media keys yet; provide local labels instead of
  // resolving a missing translation on every render.
  const labels = $derived(
    zh
      ? { previous: "上一首", play: "播放", pause: "暂停", next: "下一首" }
      : {
        previous: $t("media.previous"),
        play: $t("media.play"),
        pause: $t("media.pause"),
        next: $t("media.next"),
      },
  );
  const playPauseLabel = $derived(session.playing ? labels.pause : labels.play);
  let pending = $state(false);
  const command = new MediaCommand((state) => {
    pending = state.pending;
  });

  $effect(() => {
    // Re-key on the full session identity, not just the app id: a replacement session of
    // the same app must invalidate late replies from the previous one.
    command.setTarget(sessionIdentity(session));
  });

  async function send(action: keyof typeof commands) {
    if (pending || !enabled[action]) return;
    const target = { id: session.umid, instanceId: sessionIdentity(session) };
    await command.run(() => invoke(commands[action], target));
  }
</script>

<div class="media-transport" aria-busy={pending}>
  <div class="media-session-actions">
    <button
      data-skin="transparent"
      disabled={pending || !enabled.previous}
      aria-label={labels.previous}
      title={labels.previous}
      onclick={() => send("previous")}
    >
      <Icon iconName="IoPlaySkipBack" />
    </button>
    <button
      data-skin="transparent"
      disabled={pending || !enabled.togglePlayPause}
      aria-label={playPauseLabel}
      title={playPauseLabel}
      onclick={() => send("togglePlayPause")}
    >
      <Icon iconName={session.playing ? "IoPause" : "IoPlay"} />
    </button>
    <button
      data-skin="transparent"
      disabled={pending || !enabled.next}
      aria-label={labels.next}
      title={labels.next}
      onclick={() => send("next")}
    >
      <Icon iconName="IoPlaySkipForward" />
    </button>
  </div>
</div>

<style>
  .media-transport {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--spacing-2xs);

    .media-session-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--spacing-2xs);
    }
  }
</style>

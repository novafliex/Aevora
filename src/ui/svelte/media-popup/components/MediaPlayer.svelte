<script lang="ts">
  import type { MediaPlayer } from "@seelen-ui/lib/types";
  import { FileIcon } from "libs/ui/svelte/components/Icon";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { activatePlayer } from "libs/ui/music/activation";
  import MediaProgress from "./MediaProgress.svelte";
  import MediaTransport from "libs/ui/svelte/components/MediaTransport.svelte";

  let { session }: { session: MediaPlayer } = $props();

  const isZh = navigator.language.toLowerCase().startsWith("zh");
  const L = (zh: string, en: string) => (isZh ? zh : en);

  const thumbnail = $derived(session.thumbnail ? convertFileSrc(session.thumbnail) : "");
  const title = $derived(session.title || session.owner.name);
  const source = $derived(session.owner.name || session.umid);
  let error = $state("");

  async function openPlayer() {
    try {
      await activatePlayer(session);
      error = "";
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }
</script>

<section class="media-player" aria-label={L("当前媒体", "Current media")}>
  <div class="media-player-head">
    <button
      type="button"
      class="media-cover"
      aria-label={L("打开当前播放器", "Open current player")}
      title={error || L("打开当前播放器", "Open current player")}
      onclick={openPlayer}
    >
      {#if thumbnail}
        <img src={thumbnail} alt={L("专辑封面", "Album cover")} />
      {:else}
        <FileIcon class="media-cover-fallback" umid={session.umid} />
      {/if}
    </button>
    <div class="media-meta">
      <button
        type="button"
        class="media-meta-button"
        title={error || title}
        aria-label={title}
        onclick={openPlayer}
      >
        <strong class="aevora-truncate">{title}</strong>
        <span class="media-author aevora-truncate" title={session.author}>{session.author || source}</span>
      </button>
      <span class="media-source aevora-truncate" title={source}>{source}</span>
    </div>
  </div>

  <MediaProgress {session} />

  <div class="media-player-controls">
    <MediaTransport {session} />
  </div>

  {#if error}
    <div class="aevora-error" role="status">{error}</div>
  {/if}
</section>

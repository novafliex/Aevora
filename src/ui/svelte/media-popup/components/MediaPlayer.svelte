<script lang="ts">
  import type { MediaPlayer } from "@seelen-ui/lib/types";
  import { FileIcon, iconPackManager } from "libs/ui/svelte/components/Icon";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { activatePlayer } from "libs/ui/music/activation";
  import MediaProgress from "./MediaProgress.svelte";
  import MediaTransport from "libs/ui/svelte/components/MediaTransport.svelte";

  let { session }: { session: MediaPlayer } = $props();
  const thumbnail = $derived.by(() => {
    if(session.thumbnail) return convertFileSrc(session.thumbnail);
    const icon=iconPackManager.value.getCustomIcon("defaultPlayerThumbnail");
    return icon ? iconPackManager.resolve(icon).src : "";
  });
  let error=$state("");
  async function openPlayer(){try{await activatePlayer(session);error=""}catch(e){error=String(e)}}
</script>

<div class="media-session" style:background-color="#202126" style:color="#f5f5f5">
  <button class="media-session-thumbnail-container" aria-label="Open player" title={error||"Open player"} onclick={openPlayer}>
    <img class="media-session-thumbnail" src={thumbnail} alt="" />
  </button>
  <button class="media-session-info" aria-label="Open player" title={error||"Open player"} onclick={openPlayer}>
    <h4 class="media-session-title">{session.title}</h4>
    <span class="media-session-author">{session.author}</span>
  </button>
  <button class="media-app-open" title={session.owner.name} onclick={openPlayer}><FileIcon class="media-session-app-icon" umid={session.umid}/></button>
  <MediaProgress {session}/>
  <MediaTransport {session}/>
  {#if error}<small role="status">{error}</small>{/if}
</div>
<style>
.media-session-info,.media-session-thumbnail-container,.media-app-open{border:0;background:none;color:inherit;cursor:pointer;padding:0;text-align:left}
.media-app-open{position:absolute;top:10px;right:10px}
.media-app-open :global(img){width:23px;height:23px}
</style>

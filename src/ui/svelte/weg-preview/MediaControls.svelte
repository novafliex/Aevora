<script lang="ts">
  import type { UserAppWindow } from "@seelen-ui/lib/types";
  import MediaTransport from "libs/ui/svelte/components/MediaTransport.svelte";
  import { mediaState } from "./mediaState.svelte.ts";
  import { matchingSession } from "libs/ui/utils/media.ts";
  import { sessionCapabilities } from "libs/ui/music/policy";

  let { windows }: { windows: UserAppWindow[] } = $props();
  // Prefer a matched session that actually exposes at least one transport control;
  // an unknown/low-capability session degrades to no preview controls.
  const session = $derived.by(() => {
    for (const window of windows) {
      const matched = matchingSession(window, mediaState.sessions);
      if (!matched) continue;
      const caps = sessionCapabilities(matched);
      if (caps.togglePlayPause || caps.previous || caps.next) return matched;
    }
    return undefined;
  });
</script>

{#if session}
  <div class="weg-preview-media">
    <MediaTransport {session} />
  </div>
{/if}

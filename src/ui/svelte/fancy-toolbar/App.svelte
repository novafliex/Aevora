<script lang="ts">
  import { Widget } from "@seelen-ui/lib";
  import { onMount } from "svelte";
  import { debounce } from "lodash";
  import Toolbar from "./components/Toolbar.svelte";
  import { focused, windowsState } from "./state/windows.svelte.ts";
  import { settingsState } from "./state/settings.svelte.ts";

  import { activity } from "libs/ui/music/activity.svelte";
  import { policy } from "./state/policy.svelte";
  import { hiddenByAutohide } from "./state/hidden.svelte";
  const screen = activity();
  const showWidget = $derived.by(() => {
    if (screen.sleeping) return false;
    const app = focused.value;
    const top = windowsState.topInteractableWindow;
    const desktop = ["Progman","WorkerW","SysListView32"].includes(app?.class ?? "");

    if (policy.value === "always") return true;
    if (!desktop && top?.isFullscreen) return false;
    if (policy.value === "edge") return !hiddenByAutohide.value;
    if (policy.value === "smart") return desktop || !top?.isZoomed;
    return desktop || (!top && !app?.exe);
  });
  const setWidgetVisibility = debounce((value: boolean) => {
    if (value) {
      Widget.self.show();
    } else {
      Widget.self.hide();
    }
  }, 100);

  $effect(() => {
    if (settingsState.isReady) {
      setWidgetVisibility(showWidget);
    }
  });

  onMount(() => {
    Widget.self.ready({ show: false }).then(() => {
      settingsState.isReady = true;
    });
  });
</script>

<Toolbar />

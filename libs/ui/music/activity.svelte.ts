import { listen } from "@tauri-apps/api/event";
import { onMount } from "svelte";
export function activity() {
  let suspended = $state(false);
  let hidden = $state(document.hidden);
  onMount(() => {
    const off = listen<boolean>("fliex-suspended", e => suspended = e.payload);
    const update = () => hidden = document.hidden;
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      void off.then(fn => fn());
    };
  });
  return { get sleeping() { return suspended; }, get active() { return !hidden && !suspended; } };
}

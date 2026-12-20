<script lang="ts">
  import { Widget } from "@seelen-ui/lib";
  import { listen } from "@tauri-apps/api/event";
  import { onMount } from "svelte";
  import { state } from "./state.svelte";
  import MenuItem from "./MenuItem.svelte";
  import Submenu from "./Submenu.svelte";
  import { nextMenuIndex } from "../weg/appManagement/menuGeometry";

  let menu: HTMLElement;

  function dismiss() { state.clear(); }

  // A hide means this instance is no longer showing. Clear before asking the
  // host to hide so stale commands can never run a second time when it recycles.
  $effect(() => {
    if (!state.data) return;
    const current = Widget.getCurrent();
    current.ready();
    return () => { state.clear(); current.hide(); };
  });

  function focusNext(event: KeyboardEvent) {
    if (!state.data || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); state.clear(); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const rows = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-menu-row]:not([data-disabled])"));
    if (!rows.length) return;
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1
      : nextMenuIndex(at, event.key === "ArrowDown" ? 1 : -1, rows.map((_, i) => i));
    rows[next]?.focus({ preventScroll: true });
  }

  onMount(() => {
    const onPointer = (e: PointerEvent) => {
      if (state.data && e.button === 0 && !(menu && e.composedPath().includes(menu))) state.clear();
    };
    const cancel = (e: Event) => {
      if (!state.data) return;
      if (e.type === "wheel" && menu && e.composedPath().includes(menu)) return;
      state.clear();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("pointerup", onPointer, true);
    window.addEventListener("keydown", focusNext, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("contextmenu", cancel, true);
    const dismiss = listen<string>("fliex::menu-dismiss", ({ payload }) => { if (payload !== state.owner) state.clear(); });
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("pointerup", onPointer, true);
      window.removeEventListener("keydown", focusNext, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("resize", cancel);
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("contextmenu", cancel, true);
      void dismiss.then(fn => fn());
    };
  });
</script>

<div class="slu-std-popover context-menu" role="menu" aria-orientation="vertical" aria-label="Context menu" tabindex="-1" bind:this={menu} oncontextmenu={(e) => e.stopPropagation()}>
  {#if state.data}
    <div class="menu-body" data-menu-id={state.data.identifier}>
      {#each state.data.items as item}
        {#if item.type === "Header"}
          <div class="menu-header" role="presentation">{item.label}</div>
        {:else if item.type === "Separator"}
          <hr />
        {:else if item.type === "Item"}
          <MenuItem {item} />
        {:else if item.type === "Submenu"}
          <Submenu {item} />
        {/if}
      {/each}
    </div>
  {/if}
</div><style>
  .context-menu {
    box-sizing: border-box;
    width: 212px;
    max-width: 100vw;
    max-height: 100vh;
    padding: 7px;
    color: #f5f5f7;
    background: rgba(40, 42, 47, .77);
    border: 1px solid rgba(255, 255, 255, .16);
    border-radius: 14px;
    box-shadow: inset 0 1px rgba(255, 255, 255, .10), 0 8px 24px rgba(0, 0, 0, .24);
    -webkit-backdrop-filter: blur(28px) saturate(130%);
    backdrop-filter: blur(28px) saturate(130%);
    font: 400 13px/34px "Segoe UI Variable Text", "Segoe UI", sans-serif;
    overflow-x: hidden;
    overflow-y: auto;
    animation: menuIn 150ms cubic-bezier(.2, .8, .2, 1);
    transform-origin: 50% 100%;
  }
  .menu-body { display: grid; gap: 1px; }
  .context-menu :global(.menu-item), .context-menu :global(.menu-item-secondary) {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 34px;
    padding: 0 9px;
    border: 1px solid transparent;
    border-radius: 8px;
    color: inherit;
    background: transparent;
    font: inherit;
    font-weight: 450;
    line-height: 34px;
    text-align: left;
    cursor: default;
    transition: background-color 140ms ease, border-color 140ms ease;
  }
  .context-menu :global(.menu-item) { width: 100%; }
  .context-menu :global(.menu-item-label) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .context-menu :global(.svg-icon) { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; color: inherit; }
  .context-menu :global(.svg-icon > svg) { width: 16px; height: 16px; }
  .context-menu :global(.menu-check) { flex: none; width: 16px; height: 16px; }
  .context-menu :global(.menu-item:hover:not(:disabled)), .context-menu :global(.menu-item:focus-visible) { background: rgba(255, 255, 255, .10); border-color: rgba(255, 255, 255, .04); outline: none; }
  .context-menu :global(.menu-item[aria-checked="true"]) { background: rgba(255, 255, 255, .055); }
  .context-menu :global(.menu-item:disabled) { opacity: .42; }
  .context-menu :global(.menu-item.danger) { color: #d1a4a4; }
  .context-menu :global(.menu-item-row) { display: flex; }
  .context-menu :global(.menu-item-row > .menu-item) { flex: 1; min-width: 0; }
  .context-menu :global(.menu-item-row .menu-item-secondary) { flex: none; width: 34px; padding: 0 9px; }
  .context-menu :global(.menu-item-img-icon) { flex: none; width: 16px; height: 16px; object-fit: contain; border-radius: 3px; }
  .context-menu :global(.menu-item-chevron) { flex: none; width: 12px; height: 12px; opacity: .55; }
  .menu-header { padding: 2px 9px 3px; color: rgba(255, 255, 255, .48); font-size: 11px; font-weight: 500; line-height: 18px; letter-spacing: .025em; }
  .context-menu hr { height: 1px; margin: 5px 4px; border: 0; background: rgba(255, 255, 255, .09); }
  @keyframes menuIn { from { opacity: 0; transform: translateY(3px) scale(.975); } to { opacity: 1; transform: translateY(0) scale(1); } }
  @media (prefers-color-scheme: light) {
    .context-menu { color: #24262b; background: rgba(246, 247, 250, .83); border-color: rgba(25, 30, 40, .12); box-shadow: inset 0 1px rgba(255, 255, 255, .66), 0 8px 24px rgba(0, 0, 0, .13); }
    .context-menu :global(.menu-item:hover:not(:disabled)), .context-menu :global(.menu-item:focus-visible) { background: rgba(25, 30, 40, .075); border-color: rgba(25, 30, 40, .035); }
    .context-menu :global(.menu-item[aria-checked="true"]) { background: rgba(25, 30, 40, .04); }
    .context-menu :global(.menu-item.danger) { color: #a14646; }
    .menu-header { color: rgba(36, 38, 43, .52); }
    .context-menu hr { background: rgba(25, 30, 40, .11); }
  }
  @media (prefers-reduced-motion: reduce) { .context-menu { animation: none; } }
</style>








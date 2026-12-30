<script lang="ts">
  import { emit, listen } from "@tauri-apps/api/event";
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import { onMount } from "svelte";
  import { POPUP_VISIBILITY_EVENT } from "libs/ui/svelte/utils/popupLifecycle.ts";
  import { state } from "./state.svelte";
  import MenuItem from "./MenuItem.svelte";
  import Submenu from "./Submenu.svelte";
  import { nextMenuIndex } from "../weg/appManagement/menuGeometry";
  let menu: HTMLElement;

  // The context menu can open while another popup or a background window keeps the
  // foreground, so its own keydown/pointer listeners never see outside clicks or Esc.
  // Poll global input only while the menu is actually open and dismiss on:
  // - left/right mouse press outside this menu's window rect (click-away),
  // - Escape pressed while the menu window does not have keyboard focus.
  $effect(() => {
    const activeMenu = state.data;
    if (!activeMenu) return;
    let disposed = false;
    let polling = false;
    let wasPressed = true; // ignore the click that just opened the menu
    const openedAt = performance.now();
    const timer = window.setInterval(async () => {
      // A slow IPC round must not queue more polls or reorder button edges.
      if (disposed || polling || state.data !== activeMenu) return;
      polling = true;
      try {
        const [left, right, esc] = await Promise.all([
          invoke(SeelenCommand.GetKeyState, { key: "0x01" }),
          invoke(SeelenCommand.GetKeyState, { key: "0x02" }),
          // The capture-phase keydown handler already receives Escape while focused.
          document.hasFocus() ? false : invoke(SeelenCommand.GetKeyState, { key: "0x1B" }),
        ]);
        if (disposed || state.data !== activeMenu) return;
        if (esc) {
          state.clear();
          return;
        }
        const pressed = left || right;
        if (pressed && !wasPressed && performance.now() - openedAt >= 150) {
          const [x, y] = await invoke(SeelenCommand.GetMousePosition);
          if (disposed || state.data !== activeMenu) return;
          const r = Widget.self.rect;
          const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
          if (!inside) {
            state.clear();
            return;
          }
        }
        wasPressed = pressed;
      } catch {
        // Ignore transient IPC failures; the menu can still be closed by its own UI.
      } finally {
        polling = false;
      }
    }, 50);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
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
  // Other popups (Dock window previews) use the shared visibility event to stay
  // mutually exclusive with an open menu, including while the menu is unfocused.
  $effect(() => {
    const open = !!state.data;
    void emit(POPUP_VISIBILITY_EVENT, { id: Widget.getCurrent().id, open }).catch(() => {});
  });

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
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("contextmenu", cancel, true);
    const dismiss = listen<string>("fliex::menu-dismiss", ({ payload }) => {
      if (state.data && payload !== state.owner) state.clear();
    });
    const unsubscribeVisibility = Widget.getCurrent().onVisibilityChange((visible) => {
      if (!visible) void emit(POPUP_VISIBILITY_EVENT, { id: Widget.getCurrent().id, open: false }).catch(() => {});
    });
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("pointerup", onPointer, true);
      window.removeEventListener("keydown", focusNext, true);
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("contextmenu", cancel, true);
      void dismiss.then(fn => fn());
      unsubscribeVisibility();
    };
  });
</script>

<!-- The host sizes this popup from its content. Viewport units would constrain
     the next menu to the size of the previous (possibly empty) popup. -->
<div class="slu-std-popover context-menu" role="menu" aria-orientation="vertical" aria-label="Context menu" tabindex="-1" bind:this={menu}
  style:--work-height={state.data ? `${window.screen.availHeight}px` : undefined}>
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
    box-sizing: border-box; width: 212px;
    padding: 7px; color: var(--slu-std-fg-color, #f5f5f7);
    background: color-mix(in srgb, var(--slu-std-bg-light-color, #282a2f) 88%, transparent);
    border: 1px solid color-mix(in srgb, var(--slu-std-fg-color, #ffffff) 16%, transparent);
    border-radius: 14px;
    box-shadow: inset 0 1px rgb(255 255 255 / 10%), 0 8px 24px rgb(0 0 0 / 24%);
    -webkit-backdrop-filter: blur(26px) saturate(130%); backdrop-filter: blur(26px) saturate(130%);
    max-height: min(520px, calc(var(--work-height, 544px) - 24px));
    overflow-y: auto;
    overflow-x: hidden;
    font: 400 13px/34px var(--aevora-font, "Segoe UI Variable Text", "Segoe UI", sans-serif);
    animation: menuIn 150ms cubic-bezier(.2, .8, .2, 1); transform-origin: 50% 100%;
  }
  .menu-body { display: grid; gap: 1px; }
  .context-menu :global(.menu-item), .context-menu :global(.menu-item-secondary) {
    box-sizing: border-box; display: flex; align-items: center; min-height: 34px; padding: 0 9px;
    border: 1px solid transparent; border-radius: 8px; color: inherit; background: transparent;
    font: inherit; font-weight: 450; line-height: 34px; text-align: left; cursor: default;
    transition: background-color 140ms ease, border-color 140ms ease;
  }
  .context-menu :global(.menu-item) { width: 100%; }
  .context-menu :global(.menu-item-label) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-left: 9px; }
  .context-menu :global(.menu-item .svg-icon) { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; color: inherit; }
  .context-menu :global(.menu-item .svg-icon > svg) { width: 16px; height: 16px; }
  .context-menu :global(.menu-check) { flex: none; width: 16px; height: 16px; }
  .context-menu :global(.menu-item:hover:not(:disabled)), .context-menu :global(.menu-item:focus-visible) {
    background: color-mix(in srgb, var(--slu-std-fg-color, #ffffff) 10%, transparent);
    border-color: color-mix(in srgb, var(--slu-std-fg-color, #ffffff) 4%, transparent); outline: none;
  }
  .context-menu :global(.menu-item[aria-checked="true"]) { background: var(--slu-std-ui-selected-overlay, rgb(255 255 255 / 5.5%)); }
  .context-menu :global(.menu-item:disabled) { opacity: .42; }
  .context-menu :global(.menu-item.danger) { color: var(--color-red-600, #d1a4a4); }
  .context-menu :global(.menu-item-row) { display: flex; }
  .context-menu :global(.menu-item-row > .menu-item) { flex: 1; min-width: 0; }
  .context-menu :global(.menu-item-row .menu-item-secondary) { flex: none; width: 34px; padding: 0 9px; justify-content: center; }
  .context-menu :global(.menu-item-img-icon) { flex: none; width: 16px; height: 16px; object-fit: contain; border-radius: 3px; }
  .context-menu :global(.menu-item-chevron) { flex: none; width: 12px; height: 12px; opacity: .55; margin-left: 9px; }
  .menu-header { padding: 2px 9px 3px; color: var(--slu-std-fg-muted-color, rgb(255 255 255 / 48%)); font-size: 11px; font-weight: 500; line-height: 18px; letter-spacing: .025em; }
  .context-menu hr { height: 1px; margin: 5px 4px; border: 0; background: color-mix(in srgb, var(--slu-std-fg-color, #ffffff) 9%, transparent); }
  @keyframes menuIn { from { opacity: 0; transform: translateY(3px) scale(.975); } to { opacity: 1; transform: translateY(0) scale(1); } }
  @media (prefers-reduced-motion: reduce) { .context-menu { animation: none; } }
</style>

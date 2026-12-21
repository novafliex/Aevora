import { Widget } from "@seelen-ui/lib";
import type { ContextMenu } from "@seelen-ui/lib/types";
import { emitTo } from "@tauri-apps/api/event";
const CLOSE = "close-context-menu-chain";
let data = $state<ContextMenu | null>(null), owner = $state<string | null>(null), forwardTo = $state<string | null>(null), hasFocused = $state(false);
Widget.self.onTrigger(({ customArgs }) => {
  data = (customArgs?.menu as ContextMenu | undefined) ?? null;
  owner = (customArgs?.owner as string | undefined) ?? null;
  forwardTo = (customArgs?.forwardTo as string | undefined) ?? null;
  hasFocused = false;
});
export function clearContextMenu(): void { data = null; owner = null; forwardTo = null; hasFocused = false; }
export function closeContextMenuChain(): void {
  const parent = forwardTo || owner;
  clearContextMenu(); Widget.self.hide();
  if (parent && parent !== owner) void emitTo(parent, CLOSE);
}
Widget.self.webview.listen(CLOSE, closeContextMenuChain);
Widget.self.onVisibilityChange(visible => { if (!visible) clearContextMenu(); });
class State {
  get data() { return data; }
  get owner() { return owner; }
  get forwardTo() { return forwardTo; }
  get hasFocused() { return hasFocused; }
  focusItem() { hasFocused = true; }
  clear() { clearContextMenu(); void Widget.self.hide(); }
}
export const state = new State();

import { listen, emit } from "@tauri-apps/api/event";
import type { ContextMenuItem } from "@seelen-ui/lib/types";
const key = "fliex-toolbar-policy-v1";
const labels = {
  desktop: ["仅桌面显示", "Desktop only"],
  smart: ["智能显示", "Smart"],
  edge: ["边缘唤出", "Reveal at edge"],
  always: ["始终显示", "Always visible"],
};
let mode = $state(localStorage.getItem(key) || "desktop");
export const policy = { get value() {return mode;} };
function apply(value: string) {
  if (!Object.hasOwn(labels,value)) return;
  mode = value;
  localStorage.setItem(key, value);
}
void listen<string>(key, e => apply(e.payload));
export function choosePolicy(action: string) {
  if (!action.startsWith("policy-")) return;
  apply(action.slice(7));
  void emit(key,mode);
}
const id = crypto.randomUUID();
export function policyMenu(callbackEvent:string):ContextMenuItem {
  const zh = navigator.language.startsWith("zh");
  return { type:"Submenu", label:zh?"状态栏显示":"Status bar visibility",identifier:id,
    items:Object.entries(labels).map(([value,label])=>({type:"Item" as const,key:"policy-"+value,
      label:label[zh?0:1]!,checked:value===mode,callbackEvent})) };
}

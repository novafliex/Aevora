import type { ContextMenuItem } from "@seelen-ui/lib/types";

export const menuViewportGap = 8;

/** Place a menu inside the physical monitor rect. */
export function constrainToWorkArea(
  x: number, y: number, width: number, height: number,
  area: { left: number; top: number; right: number; bottom: number }, gap = menuViewportGap,
) {
  const maxX = Math.max(area.left + gap, area.right - gap - width);
  const maxY = Math.max(area.top + gap, area.bottom - gap - height);
  return { x: Math.min(Math.max(x, area.left + gap), maxX), y: Math.min(Math.max(y, area.top + gap), maxY) };
}
export function placePopup(anchor: {x:number;y:number;width:number;height:number}, dock: {left:number;top:number;width:number;height:number}|null, size: {width:number;height:number}, screen: {left:number;top:number;width:number;height:number}, scale: number, gap = 8) {
  const x = anchor.x * scale;
  const centerY = screen.top + screen.height / 2;
  const below = !!dock && dock.top < centerY;
  const top = below ? (dock.top + dock.height) * scale + gap : anchor.y * scale - gap - size.height;
  return constrainToWorkArea(x - size.width / 2, top, size.width, size.height, {left:screen.left,top:screen.top,right:screen.left + screen.width,bottom:screen.top + screen.height}, gap);
}
export interface MusicMenuSessionInfo {
  /** Whether the active session has a synchronized lyrics source. */
  canLyrics: boolean;
  /** Display name of the active session's app (for the "source" header). */
  status?: string;
}

export function musicMenuItems(
  prefs: { mode: "song" | "lyrics" | "auto"; lockedId?: string | null; manualId?: string | null },
  callbackEvent: string, zh: boolean,
  make: (key: string, label: string, icon: string, checked?: boolean) => ContextMenuItem,
  session?: MusicMenuSessionInfo,
): ContextMenuItem[] {
  const canLyrics = session?.canLyrics ?? true;
  return [
    make("open", zh ? "打开当前播放器" : "Open current player", "RiWindowsFill"),
    { type: "Separator" },
    { type: "Header", label: zh ? "显示模式" : "Display mode" },
    make("song", zh ? "歌曲信息" : "Song information", "RiMusic2Line", prefs.mode === "song"),
    // Only sessions with a synchronized lyrics source expose the lyrics row.
    ...(canLyrics ? [make("lyrics", zh ? "滚动歌词" : "Scrolling lyrics", "RiTextSpacing", prefs.mode !== "song")] : []),
    { type: "Separator" },
    make("details", zh ? "播放器设置" : "Player settings", "RiSettings3Line"),
    make("hide", zh ? "隐藏播放器" : "Hide player", "RiCloseCircleLine"),
  ];
}
export function nextMenuIndex(current: number, direction: 1 | -1, enabled: number[]) {
  if (!enabled.length) return -1;
  const at = enabled.indexOf(current);
  if (at < 0) return direction === 1 ? enabled[0]! : enabled[enabled.length - 1]!;
  return enabled[(at + direction + enabled.length) % enabled.length]!;
}

/** Radio-like context actions fire once and dismiss the whole submenu chain. */
export function isExclusiveContextAction(key: string, callbackEvent: string): boolean {
  return key.startsWith("policy-")
    || key.startsWith("dock-width-")
    || key.startsWith("dock-max-visible-")
    || key.startsWith("dock-animation-")
    || key.startsWith("dock-hover-scale-")
    || key === "dock-stack-windows"
    || callbackEvent.startsWith("fliex::music-menu::");
}


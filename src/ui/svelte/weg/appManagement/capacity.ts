/** All dimensions are CSS pixels, independent of monitor DPI. */
export const DEFAULT_DOCK_WIDTH_PERCENT = 80;
export const WIDTH_OPTIONS = [50, 60, 70, 80, 90, 100] as const;
export const DEFAULT_MAX_VISIBLE_APPS = 10;
export const MAX_VISIBLE_OPTIONS = [8, 10, 12, 14, 16, 20] as const;
export const ARROW_WIDTH = 24;
export const STANDARD_MEDIA_WIDTH = 426;
export const HOVER_SCALE_OPTIONS = [1, 1.1, 1.2] as const;
export const DEFAULT_HOVER_SCALE = 1.1;
export const ANIMATION_OPTIONS = ["off", "subtle", "full"] as const;
export type DockAnimationMode = (typeof ANIMATION_OPTIONS)[number];
export const DEFAULT_ANIMATION_MODE: DockAnimationMode = "full";
export const DOCK_WIDTH_STORAGE_KEY = "aevora.dock.maximum-width-percent.v1";
export const DOCK_MAX_VISIBLE_STORAGE_KEY = "aevora.dock.max-visible-apps.v1";
export const DOCK_HOVER_SCALE_STORAGE_KEY = "aevora.dock.hover-scale.v1";
export const DOCK_ANIMATION_STORAGE_KEY = "aevora.dock.animation.v1";
export const DOCK_STACK_WINDOWS_STORAGE_KEY = "aevora.dock.stack-windows.v1";

export function normalizeDockWidth(value: unknown): number {
  const percent = Number(value);
  return Number.isFinite(percent) && percent >= 50 && percent <= 100
    ? Math.round(percent) : DEFAULT_DOCK_WIDTH_PERCENT;
}

export function normalizeMaxVisibleApps(value: unknown): number {
  const count = Number(value);
  return (MAX_VISIBLE_OPTIONS as readonly number[]).includes(count)
    ? count
    : DEFAULT_MAX_VISIBLE_APPS;
}

/** Read a persisted max-visible value; missing or invalid values use the default. */
export function readPersistedMaxVisible(raw: string | null): number {
  return raw === null || raw === "" ? DEFAULT_MAX_VISIBLE_APPS : normalizeMaxVisibleApps(raw);
}

export function serializeMaxVisible(value: number): string {
  return String(normalizeMaxVisibleApps(value));
}

export function normalizeHoverScale(value: unknown): number {
  const scale = Number(value);
  return (HOVER_SCALE_OPTIONS as readonly number[]).includes(scale)
    ? scale
    : DEFAULT_HOVER_SCALE;
}

export function readPersistedHoverScale(raw: string | null): number {
  return raw === null || raw === "" ? DEFAULT_HOVER_SCALE : normalizeHoverScale(raw);
}

export function serializeHoverScale(value: number): string {
  return String(normalizeHoverScale(value));
}

export function normalizeAnimationMode(value: unknown): DockAnimationMode {
  const mode = String(value ?? "");
  return (ANIMATION_OPTIONS as readonly string[]).includes(mode)
    ? mode as DockAnimationMode
    : DEFAULT_ANIMATION_MODE;
}

export function readPersistedAnimationMode(raw: string | null): DockAnimationMode {
  return raw === null || raw === "" ? DEFAULT_ANIMATION_MODE : normalizeAnimationMode(raw);
}

export function animationDurationMs(mode: DockAnimationMode): number {
  switch (mode) {
    case "off":
      return 0;
    case "subtle":
      return 120;
    default:
      return 180;
  }
}

export function readPersistedBoolean(raw: string | null, fallback = false): boolean {
  return raw === "true" ? true : raw === "false" ? false : fallback;
}

export function serializeBoolean(value: boolean): string {
  return value ? "true" : "false";
}

interface CapacityInput {
  screenWidth: number;
  percent: number;
  margin: number;
  padding: number;
  preferredSize: number;
  gap: number;
  itemCount: number;
  mediaVisible: boolean;
  /** Maximum number of simultaneously visible application icons. */
  maxVisible?: number;
}

export function planDockCapacity(input: CapacityInput) {
  const gap = Math.max(0, input.gap);
  const count = Math.max(0, Math.floor(input.itemCount));
  const maximumWidth = Math.max(0, Math.floor(input.screenWidth * normalizeDockWidth(input.percent) / 100));
  const contentWidth = Math.max(0, maximumWidth - 2 * (input.margin + input.padding) - 2);
  const preferredSize = Math.max(1, Math.floor(input.preferredSize));
  // Do not enlarge explicit small sizes. Automatic shrinking stops at 32 DIP or 80%.
  const minimumSize = Math.min(preferredSize, Math.max(32, Math.ceil(preferredSize * 0.8)));
  const mediaGap = input.mediaVisible && count ? Math.max(12, gap) : 0;
  const reserveForApp = count ? minimumSize + ARROW_WIDTH * 2 : 0;
  const mediaWidth = input.mediaVisible
    ? Math.min(STANDARD_MEDIA_WIDTH, Math.max(0, contentWidth - reserveForApp - mediaGap))
    : 0;
  const available = Math.max(0, contentWidth - mediaWidth - mediaGap);
  if (!count) return { maximumWidth, contentWidth, mediaWidth, mediaGap, itemSize: preferredSize, viewportWidth: 0, overflowing: false, slots: 0, maxVisible: normalizeMaxVisibleApps(input.maxVisible ?? DEFAULT_MAX_VISIBLE_APPS) };
  const requestedMaxVisible = Number(input.maxVisible);
  const maxVisible = Number.isFinite(requestedMaxVisible) && requestedMaxVisible >= 1
    ? Math.round(requestedMaxVisible)
    : DEFAULT_MAX_VISIBLE_APPS;
  // Size icons for the number of icons that can be visible, not for hidden apps
  // waiting behind the arrows; adding hidden apps must not shrink visible icons.
  const visibleTarget = Math.max(1, Math.min(count, maxVisible));
  const fitSize = Math.floor((available - (visibleTarget - 1) * gap) / visibleTarget);
  const itemSize = Math.max(minimumSize, Math.min(preferredSize, fitSize));
  const naturalWidth = count * itemSize + (count - 1) * gap;
  const overflowing = naturalWidth > available || count > maxVisible;
  const viewportAvailable = Math.max(0, available - (overflowing ? ARROW_WIDTH * 2 : 0));
  const widthSlots = Math.max(0, Math.min(count, Math.floor((viewportAvailable + gap) / (itemSize + gap))));
  const slots = Math.max(0, Math.min(widthSlots, maxVisible));
  const viewportWidth = slots ? slots * itemSize + (slots - 1) * gap : 0;
  return { maximumWidth, contentWidth, mediaWidth, mediaGap, itemSize, viewportWidth, overflowing, slots, maxVisible };
}

/** Separators do not consume application slots counted by the capacity rail. */
export function countCapacityItems(items: readonly { type: string }[]): number {
  return items.filter((item) => item.type !== "Separator").length;
}

/** Snap to the nearest start of a complete icon, respecting the final scroll boundary. */
export function snapScrollOffset(offset: number, stride: number, maximum: number): number {
  if (stride <= 0 || maximum <= 0) return 0;
  if (offset >= maximum - stride / 2) return maximum;
  return Math.max(0, Math.min(maximum, Math.round(offset / stride) * stride));
}

export const EVENT = "aevora::dock-maximum-width-changed";
export const MAX_VISIBLE_EVENT = "aevora::dock-max-visible-changed";
export const HOVER_SCALE_EVENT = "aevora::dock-hover-scale-changed";
export const ANIMATION_EVENT = "aevora::dock-animation-changed";
export const STACK_WINDOWS_EVENT = "aevora::dock-stack-windows-changed";

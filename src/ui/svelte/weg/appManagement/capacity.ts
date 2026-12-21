/** All dimensions are CSS pixels, independent of monitor DPI. */
export const DEFAULT_DOCK_WIDTH_PERCENT = 80;
export const WIDTH_OPTIONS = [50, 60, 70, 80, 90, 100] as const;
export const ARROW_WIDTH = 24;
export const STANDARD_MEDIA_WIDTH = 426;

export function normalizeDockWidth(value: unknown): number {
  const percent = Number(value);
  return Number.isFinite(percent) && percent >= 50 && percent <= 100
    ? Math.round(percent) : DEFAULT_DOCK_WIDTH_PERCENT;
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
}

export function planDockCapacity(input: CapacityInput) {
  const gap = Math.max(0, input.gap);
  const count = Math.max(0, Math.floor(input.itemCount));
  const maximumWidth = Math.max(0, Math.floor(input.screenWidth * normalizeDockWidth(input.percent) / 100));
  const contentWidth = Math.max(0, maximumWidth - 2 * (input.margin + input.padding) - 2);
  const preferredSize = Math.max(1, Math.floor(input.preferredSize));
  // Preserve a user-selected smaller icon size, but only shrink larger sizes by up to 20%.
  const minimumSize = Math.min(preferredSize, Math.max(28, Math.ceil(preferredSize * 0.8)));
  const mediaGap = input.mediaVisible && count ? gap : 0;
  const reserveForApp = count ? minimumSize + ARROW_WIDTH * 2 : 0;
  const mediaWidth = input.mediaVisible
    ? Math.min(STANDARD_MEDIA_WIDTH, Math.max(0, contentWidth - reserveForApp - mediaGap))
    : 0;
  const available = Math.max(0, contentWidth - mediaWidth - mediaGap);
  if (!count) return { maximumWidth, contentWidth, mediaWidth, mediaGap, itemSize: preferredSize, viewportWidth: 0, overflowing: false, slots: 0 };
  const fitSize = Math.floor((available - (count - 1) * gap) / count);
  const itemSize = Math.max(minimumSize, Math.min(preferredSize, fitSize));
  const naturalWidth = count * itemSize + (count - 1) * gap;
  const overflowing = naturalWidth > available;
  const viewportAvailable = Math.max(0, available - (overflowing ? ARROW_WIDTH * 2 : 0));
  const slots = Math.max(0, Math.min(count, Math.floor((viewportAvailable + gap) / (itemSize + gap))));
  const viewportWidth = slots ? slots * itemSize + (slots - 1) * gap : 0;
  return { maximumWidth, contentWidth, mediaWidth, mediaGap, itemSize, viewportWidth, overflowing, slots };
}

/** Snap to the nearest start of a complete icon, respecting the final scroll boundary. */
export function snapScrollOffset(offset: number, stride: number, maximum: number): number {
  if (stride <= 0 || maximum <= 0) return 0;
  if (offset >= maximum - stride / 2) return maximum;
  return Math.max(0, Math.min(maximum, Math.round(offset / stride) * stride));
}

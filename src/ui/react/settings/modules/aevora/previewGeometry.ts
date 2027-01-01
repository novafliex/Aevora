/**
 * Preview sizing for the desktop workspace card.
 *
 * The wallpaper command reports `screen` and widget `box` bounds in physical
 * pixels, while the preview stage scales the whole screen into its inline size
 * (cqw = 1% of the screen's physical width). Mirror the real workspace widget
 * (fliex/desktop-widget-source/workspace) so preview icons keep the same
 * proportion to the desktop as the real card:
 *
 * - normal widget: CSS px are rendered at `devicePixelRatio` physical pixels.
 * - signature widget: main.ts sets `root.style.zoom = 1.5 * min(w/2560, h/1440)`
 *   using CSS screen values, so CSS px become `1.5 * min(screen/2560)` physical
 *   pixels regardless of the monitor DPR.
 * - tiles cap icons at `29cqh` (29% of the rendered card height) and at the
 *   grid cell width; vertical rows use `0.72 * iconSize + 6`; non-tile entries
 *   draw the image at 76% of an `iconSize + 10` box.
 */

export const PREVIEW_ICON_MIN_CQW = 0.5;
export const PREVIEW_ICON_MAX_CQW = 5;
const PREVIEW_TITLE_MIN_CQW = 0.9;
const PREVIEW_TITLE_MAX_CQW = 3;
const PREVIEW_DETAIL_MIN_CQW = 0.15;
const PREVIEW_DETAIL_MAX_CQW = 1.5;
const PREVIEW_PADDING_MIN_CQW = 0.2;
const PREVIEW_PADDING_MAX_CQW = 2.5;

const SIGNATURE_BASE_WIDTH = 2560;
const SIGNATURE_BASE_HEIGHT = 1440;
const SIGNATURE_WIDTH = 591;
const SIGNATURE_HEIGHT = 192;

const FALLBACK_GEOMETRY: WorkspacePreviewGeometry = {
  iconCqw: 2.4,
  titleCqw: 0.9,
  itemGapCqw: 0.4,
  titleGapCqw: 0.4,
  paddingCqw: 0.4,
};

export type PreviewGeometryLayout = "grid" | "horizontal" | "vertical";

export interface PreviewWorkspaceConfig {
  iconSize?: number;
  gap?: number;
  columns?: number;
  layout?: PreviewGeometryLayout;
  signature?: boolean;
}

export interface PreviewGeometryInput {
  screen?: { width?: number; height?: number } | null;
  box?: { width?: number; height?: number } | null;
  config?: PreviewWorkspaceConfig | null;
  devicePixelRatio?: number;
}

export interface WorkspacePreviewGeometry {
  /** Icon edge length in cqw of the preview stage. */
  iconCqw: number;
  /** Title font size in cqw of the preview stage. */
  titleCqw: number;
  /** Gap between entries (grid/flex gap) in cqw. */
  itemGapCqw: number;
  /** Gap between the title and entries in cqw. */
  titleGapCqw: number;
  /** Card padding in cqw. */
  paddingCqw: number;
}

function finite(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function workspacePreviewGeometry(input: PreviewGeometryInput): WorkspacePreviewGeometry {
  const config = input.config ?? {};
  const iconSize = clamp(finite(config.iconSize, 48), 28, 96);
  const gapCss = clamp(finite(config.gap, 12), 2, 32);
  const columns = clamp(Math.round(finite(config.columns, 0)), 0, 12);
  const layout: PreviewGeometryLayout = config.layout === "horizontal" || config.layout === "vertical"
    ? config.layout
    : "grid";
  const rawDpr = finite(input.devicePixelRatio, 0);
  const dpr = rawDpr > 0 ? rawDpr : 1;
  const screenWidth = finite(input.screen?.width, 0);
  const screenHeight = finite(input.screen?.height, 0);
  if (!(screenWidth > 0)) return { ...FALLBACK_GEOMETRY };
  const effectiveHeight = screenHeight > 0 ? screenHeight : screenWidth * 9 / 16;

  // main.ts uses window.screen CSS dimensions against a 2560x1440 baseline.
  const screenScale = Math.min(screenWidth / SIGNATURE_BASE_WIDTH, effectiveHeight / SIGNATURE_BASE_HEIGHT);
  const signature = config.signature === true;
  // Physical pixels per CSS pixel inside the widget window.
  const physicalPerCss = signature ? 1.5 * screenScale : dpr;
  const tiles = columns > 0;

  let boxWidth = Math.max(0, finite(input.box?.width, 0));
  let boxHeight = Math.max(0, finite(input.box?.height, 0));
  if (signature) {
    if (!boxHeight) boxHeight = SIGNATURE_HEIGHT * screenScale;
    if (!boxWidth) boxWidth = SIGNATURE_WIDTH * screenScale;
  }

  let iconPhysical: number;
  if (layout === "vertical") {
    const cssSize = 0.72 * iconSize + 6;
    iconPhysical = (tiles ? cssSize : cssSize * 0.76) * physicalPerCss;
  } else if (tiles) {
    iconPhysical = iconSize * physicalPerCss;
    if (boxHeight > 0) iconPhysical = Math.min(iconPhysical, 0.29 * boxHeight);
    if (layout === "grid" && boxWidth > 0) {
      const cardPadding = signature ? 0 : 4;
      const entriesPadding = signature ? 0 : 2;
      const entriesFraction = signature ? 0.956 : 1;
      const entriesWidth = entriesFraction * Math.max(0, boxWidth - 2 * cardPadding * physicalPerCss)
        - 2 * entriesPadding * physicalPerCss;
      const gapPhysical = signature
        ? gapCss * physicalPerCss
        : Math.min(gapCss * physicalPerCss, 0.03 * boxWidth);
      // Entry border (1px) + horizontal padding (4px) each side.
      const cellWidth = (entriesWidth - (columns - 1) * gapPhysical) / columns
        - 2 * 5 * physicalPerCss;
      if (cellWidth > 0) iconPhysical = Math.min(iconPhysical, cellWidth);
    }
  } else {
    iconPhysical = 0.76 * (iconSize + 10) * physicalPerCss;
  }

  const iconCqw = clamp(iconPhysical * 100 / screenWidth, PREVIEW_ICON_MIN_CQW, PREVIEW_ICON_MAX_CQW);

  let titleCss = tiles ? 17 : 14;
  if (tiles && boxHeight > 0 && boxHeight / dpr < 120) titleCss = 15;
  const titleCqw = clamp(
    titleCss * physicalPerCss * 100 / screenWidth,
    PREVIEW_TITLE_MIN_CQW,
    PREVIEW_TITLE_MAX_CQW,
  );

  let itemGapPhysical: number;
  if (tiles) {
    const raw = gapCss * physicalPerCss;
    itemGapPhysical = signature && layout === "grid"
      ? raw
      : Math.min(raw, 0.03 * (boxWidth || screenWidth));
  } else if (layout === "vertical") {
    itemGapPhysical = gapCss * 0.65 * physicalPerCss;
  } else {
    itemGapPhysical = gapCss * physicalPerCss;
  }
  const itemGapCqw = clamp(
    itemGapPhysical * 100 / screenWidth,
    PREVIEW_DETAIL_MIN_CQW,
    PREVIEW_DETAIL_MAX_CQW,
  );

  let titleGapPhysical: number;
  if (tiles) {
    if (signature) titleGapPhysical = 11.333 * physicalPerCss;
    else if (boxHeight > 0) titleGapPhysical = clamp(0.06 * boxHeight, 5 * dpr, 11 * dpr);
    else titleGapPhysical = 10 * physicalPerCss;
  } else {
    titleGapPhysical = 10 * physicalPerCss;
  }
  const titleGapCqw = clamp(
    titleGapPhysical * 100 / screenWidth,
    PREVIEW_DETAIL_MIN_CQW,
    PREVIEW_DETAIL_MAX_CQW,
  );

  const paddingPhysical = tiles
    ? signature
      ? 0.022 * boxWidth
      : 4 * physicalPerCss
    : 16 * physicalPerCss;
  const paddingCqw = clamp(
    paddingPhysical * 100 / screenWidth,
    PREVIEW_PADDING_MIN_CQW,
    PREVIEW_PADDING_MAX_CQW,
  );

  return {
    iconCqw: round3(iconCqw),
    titleCqw: round3(titleCqw),
    itemGapCqw: round3(itemGapCqw),
    titleGapCqw: round3(titleGapCqw),
    paddingCqw: round3(paddingCqw),
  };
}

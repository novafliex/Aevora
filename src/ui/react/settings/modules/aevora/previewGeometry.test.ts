import assert from "node:assert/strict";
import test from "node:test";
import {
  PREVIEW_ICON_MAX_CQW,
  PREVIEW_ICON_MIN_CQW,
  workspacePreviewGeometry,
  type PreviewGeometryInput,
} from "./previewGeometry.ts";

const LEGACY_PREVIEW_ICON_CQW = 3.6;

function geometry(input: PreviewGeometryInput) {
  return workspacePreviewGeometry(input);
}

function close(actual: number, expected: number, epsilon = 0.0015) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

test("default 48px icon matches the real widget at 4K 150% (2560x1440 logical)", () => {
  // 2560x1440 logical desktop, physical 3840x2160; workspace box span 454x158 css.
  const result = geometry({
    screen: { width: 3840, height: 2160 },
    box: { width: 681, height: 237 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid" },
    devicePixelRatio: 1.5,
  });
  // min(48px * 1.5 = 72, 29cqh = 0.29 * 237 = 68.73) physical px.
  close(result.iconCqw, 1.79);
  assert.ok(result.iconCqw < LEGACY_PREVIEW_ICON_CQW);
  assert.ok(result.iconCqw < LEGACY_PREVIEW_ICON_CQW / 1.5, "should be close to half the old size");
  close(result.titleCqw, 0.9);
  close(result.itemGapCqw, 0.469);
  close(result.titleGapCqw, 0.37);
  close(result.paddingCqw, 0.2);
});

test("2560x1440 screen at the expected workspace box reports the same proportion", () => {
  const result = geometry({
    screen: { width: 2560, height: 1440 },
    box: { width: 454, height: 158 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid" },
    devicePixelRatio: 1,
  });
  // min(48, 0.29 * 158 = 45.82) physical px.
  close(result.iconCqw, 1.79);
  close(result.titleCqw, 0.9);
  close(result.itemGapCqw, 0.469);
  close(result.titleGapCqw, 0.37);
  assert.ok(result.iconCqw < LEGACY_PREVIEW_ICON_CQW);
});

test("iconSize 96 produces twice the icon when the card is tall enough", () => {
  const common: PreviewGeometryInput = {
    screen: { width: 3840, height: 2160 },
    box: { width: 1200, height: 600 },
    config: { gap: 12, columns: 4, layout: "grid" },
    devicePixelRatio: 1.5,
  };
  const small = geometry({ ...common, config: { ...common.config, iconSize: 48 } });
  const large = geometry({ ...common, config: { ...common.config, iconSize: 96 } });
  close(small.iconCqw, 1.875); // 48 * 1.5 / 3840
  close(large.iconCqw, 3.75); // 96 * 1.5 / 3840
  close(large.iconCqw, small.iconCqw * 2);
});

test("signature layout uses the zoomed container height cap on 2560x1440", () => {
  const result = geometry({
    screen: { width: 2560, height: 1440 },
    box: { width: 591, height: 192 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid", signature: true },
    devicePixelRatio: 1.5,
  });
  // zoom 1.5: 48 * 1.5 = 72 physical, capped by 29cqh = 0.29 * 192 = 55.68.
  close(result.iconCqw, 2.175);
  assert.ok(result.iconCqw < LEGACY_PREVIEW_ICON_CQW);
  assert.ok(result.iconCqw < LEGACY_PREVIEW_ICON_CQW / 1.5, "signature icons were ~1.66x too large");
  close(result.titleCqw, 0.996);
  close(result.itemGapCqw, 0.703);
  close(result.titleGapCqw, 0.664);
  close(result.paddingCqw, 0.508);
});

test("signature layout scales with resolution instead of device pixel ratio", () => {
  const result = geometry({
    screen: { width: 3840, height: 2160 },
    box: { width: 886.5, height: 288 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid", signature: true },
    devicePixelRatio: 1.5,
  });
  // zoom 2.25: 48 * 2.25 = 108 physical, capped by 29cqh = 0.29 * 288 = 83.52.
  close(result.iconCqw, 2.175);
  const withoutBox = geometry({
    screen: { width: 3840, height: 2160 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid", signature: true },
    devicePixelRatio: 1.5,
  });
  close(withoutBox.iconCqw, result.iconCqw);
});

test("signature height cap also bounds a larger configured icon", () => {
  const base = {
    screen: { width: 3840, height: 2160 },
    box: { width: 886.5, height: 288 },
    devicePixelRatio: 1.5,
  };
  const small = geometry({ ...base, config: { iconSize: 48, columns: 4, gap: 12, signature: true } });
  const large = geometry({ ...base, config: { iconSize: 96, columns: 4, gap: 12, signature: true } });
  close(large.iconCqw, small.iconCqw);
});

test("tiny boxes clamp to the minimum preview icon size", () => {
  const result = geometry({
    screen: { width: 3840, height: 2160 },
    box: { width: 200, height: 30 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid" },
    devicePixelRatio: 1.5,
  });
  // 29cqh = 8.7 physical px -> 0.227 cqw, clamped to the floor.
  assert.equal(result.iconCqw, PREVIEW_ICON_MIN_CQW);
});

test("very large proportions clamp to the maximum preview icon size", () => {
  const result = geometry({
    screen: { width: 800, height: 600 },
    box: { width: 2000, height: 2000 },
    config: { iconSize: 96, gap: 12, columns: 4, layout: "horizontal" },
    devicePixelRatio: 1,
  });
  assert.equal(result.iconCqw, PREVIEW_ICON_MAX_CQW);
});

test("vertical layout uses the 0.72x row icon size", () => {
  const tiles = geometry({
    screen: { width: 2560, height: 1440 },
    box: { width: 454, height: 158 },
    config: { iconSize: 48, gap: 12, columns: 1, layout: "vertical" },
    devicePixelRatio: 1,
  });
  close(tiles.iconCqw, 1.584); // 0.72 * 48 + 6 = 40.56 physical px
  const noTiles = geometry({
    screen: { width: 2560, height: 1440 },
    box: { width: 454, height: 158 },
    config: { iconSize: 48, gap: 12, columns: 0, layout: "vertical" },
    devicePixelRatio: 1,
  });
  close(noTiles.iconCqw, 1.204); // 40.56 * 0.76 = 30.83 physical px
});

test("non-tile auto grid renders icons at 76% of the padded icon box", () => {
  const result = geometry({
    screen: { width: 2560, height: 1440 },
    box: { width: 454, height: 292 },
    config: { iconSize: 48, gap: 12, columns: 0, layout: "grid" },
    devicePixelRatio: 1,
  });
  close(result.iconCqw, 1.722); // 0.76 * (48 + 10) = 44.08 physical px
});

test("narrow multi-column grids cap icons at the cell width", () => {
  const result = geometry({
    screen: { width: 3840, height: 2160 },
    box: { width: 681, height: 600 },
    config: { iconSize: 48, gap: 12, columns: 12, layout: "grid" },
    devicePixelRatio: 1.5,
  });
  // Cell content width: (663 - 11 * 18) / 12 - 15 = 23.75 physical px.
  close(result.iconCqw, 0.618, 0.002);
});

test("missing screen values use a safe fallback without throwing", () => {
  for (const screen of [undefined, null, { width: 0, height: 0 }, { width: Number.NaN, height: 1440 }]) {
    const result = geometry({
      screen,
      box: { width: 454, height: 158 },
      config: { iconSize: 48, gap: 12, columns: 4, layout: "grid" },
      devicePixelRatio: 1.5,
    });
    assert.ok(result.iconCqw >= PREVIEW_ICON_MIN_CQW && result.iconCqw <= PREVIEW_ICON_MAX_CQW);
    assert.ok(result.titleCqw > 0 && result.itemGapCqw > 0 && result.titleGapCqw > 0 && result.paddingCqw > 0);
    close(result.iconCqw, 2.4);
  }
});

test("missing config or box values keep sensible defaults", () => {
  const noBox = geometry({
    screen: { width: 2560, height: 1440 },
    config: { iconSize: 48, gap: 12, columns: 4, layout: "grid" },
    devicePixelRatio: 1,
  });
  close(noBox.iconCqw, 1.875); // 48 / 2560 * 100 without a 29cqh cap
  const noConfig = geometry({
    screen: { width: 2560, height: 1440 },
    box: { width: 454, height: 158 },
    devicePixelRatio: 1,
  });
  close(noConfig.iconCqw, 1.722); // columns default to 0 (non-tile auto grid)
  assert.ok(noConfig.titleCqw >= 0.9);
});

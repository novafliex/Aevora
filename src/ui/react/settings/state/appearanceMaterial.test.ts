import assert from "node:assert/strict";
import test from "node:test";
import {
  MATERIAL_SPEC,
  normalizeMaterial,
  resolveComponentMaterial,
  resolvePanelMaterial,
  resolveWidgetMaterial,
} from "./appearanceMaterial.ts";

test("material names are canonical and legacy values migrate", () => {
  assert.deepEqual(MATERIAL_SPEC.materials, ["glass", "minimal", "bare"]);
  assert.equal(normalizeMaterial("glass"), "glass");
  assert.equal(normalizeMaterial(" Minimal "), "minimal");
  assert.equal(normalizeMaterial("bare"), "bare");
  assert.equal(normalizeMaterial("solid"), "minimal");
  assert.equal(normalizeMaterial("none"), "bare");
  assert.equal(normalizeMaterial("unknown"), "glass");
  assert.equal(normalizeMaterial(undefined), "glass");
});

test("widget totals follow glass, minimal and bare contracts", () => {
  const glass = resolveWidgetMaterial("glass", 100);
  assert.equal(glass.background, "rgb(17 18 21 / 0.940)");
  assert.equal(glass.blur, "16px");
  assert.notEqual(glass.shadow, "none");

  const glassLow = resolveWidgetMaterial("glass", 40);
  assert.equal(glassLow.background, "rgb(17 18 21 / 0.724)");

  const minimal = resolveWidgetMaterial("solid", 40);
  assert.equal(minimal.material, "minimal");
  assert.equal(minimal.background, "rgb(17 18 21 / 0.97)");
  assert.equal(minimal.blur, "0px");
  assert.ok(minimal.shadow.includes("inset"));

  const bare = resolveWidgetMaterial("none", 100);
  assert.equal(bare.material, "bare");
  assert.equal(bare.background, "transparent");
  assert.equal(bare.border, "transparent");
  assert.equal(bare.shadow, "none");
  assert.equal(bare.blur, "0px");
});

test("global material overrides panel preset and closes blur for minimal and bare", () => {
  const glass = resolvePanelMaterial({
    material: "glass",
    panelPreset: "glass-dark",
    panelOpacity: 76,
    panelBlur: 18,
    dark: true,
  });
  assert.equal(glass.blurPx, 18);
  assert.equal(glass.backdrop, "blur(18px) saturate(1.18)");
  assert.ok(glass.background.includes("#141518"));

  const flatGlass = resolvePanelMaterial({
    material: "glass",
    panelPreset: "minimal-flat",
    panelOpacity: 76,
    panelBlur: 18,
    dark: true,
  });
  assert.equal(flatGlass.blurPx, 0);
  assert.equal(flatGlass.backdrop, "none");

  const minimalLight = resolvePanelMaterial({
    material: "minimal",
    panelPreset: "glass-dark",
    panelOpacity: 60,
    panelBlur: 24,
    dark: true,
  });
  assert.equal(minimalLight.dark, true);
  assert.equal(minimalLight.surface, "#1a1b1e");
  assert.ok(minimalLight.background.includes("#1a1b1e 97%"));
  assert.equal(minimalLight.blurPx, 0);
  assert.equal(minimalLight.backdrop, "none");

  const bare = resolvePanelMaterial({
    material: "bare",
    panelPreset: "glass-light",
    panelOpacity: 76,
    panelBlur: 18,
    dark: true,
  });
  assert.equal(bare.dark, false);
  assert.equal(bare.background, "transparent");
  assert.equal(bare.border, "transparent");
  assert.equal(bare.shadow, "none");
  assert.equal(bare.blurPx, 0);
});

test("component materials keep per-component overrides and minimum solid opacity", () => {
  const base = {
    opacity: 60,
    blur: 16,
    border: true,
    shadow: true,
    borderColor: "rgba(255,255,255,0.16)",
    shadowColor: "0 10px 28px rgba(0,0,0,0.28)",
    surface: "#111214",
  };
  const glass = resolveComponentMaterial({ ...base, material: "glass" });
  assert.equal(glass.blur, "16px");
  assert.ok(glass.background.includes("60%"));
  assert.ok(glass.shadow.startsWith("inset"));

  const minimal = resolveComponentMaterial({ ...base, material: "solid" });
  assert.equal(minimal.material, "minimal");
  assert.equal(minimal.blur, "0px");
  assert.ok(minimal.background.includes("94%"));
  assert.equal(minimal.shadow, base.shadowColor);

  const bare = resolveComponentMaterial({ ...base, material: "none" });
  assert.equal(bare.background, "transparent");
  assert.equal(bare.border, "0 solid transparent");
  assert.equal(bare.shadow, "none");
  assert.equal(bare.blur, "0px");
});

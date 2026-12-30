import assert from "node:assert/strict";
import test from "node:test";
import { accentText, luminance, solidAccent } from "./contrast.ts";

test("white action labels and swatch marks remain readable with custom accents", () => {
  for (const color of ["#000000", "#ffffff", "#00ff00", "#ffff00", "#e05252", "#3377ff", "#888888"]) {
    const a = luminance(color);
    const b = luminance(accentText(color));
    assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5);
    assert.ok(1.05 / (luminance(solidAccent(color)) + 0.05) >= 4.5);
  }
});

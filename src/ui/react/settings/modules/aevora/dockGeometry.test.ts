import assert from "node:assert/strict";
import test from "node:test";
import { dockGeometry } from "./dockGeometry.ts";

test("long Dock lists show fewer apps at the same scale", () => {
  for (const vertical of [true, false]) {
    for (const width of [220, 320, 500]) {
      for (const size of [28, 48, 80]) {
        for (const padding of [0, 12, 40]) {
          const { visible, scale } = dockGeometry(size, 12, padding, 100, vertical, false, width, 396);
          assert.equal(scale, dockGeometry(size, 12, padding, 1, vertical, false, width, 396).scale);
          assert.ok(visible >= 1);
          const strip = visible * size + (visible - 1) * 12 + padding * 2;
          assert.ok(((vertical ? size + padding * 2 : strip) + 396) * scale + 16 <= width + 0.001);
          assert.ok((vertical ? strip : size + padding * 2) * scale <= 106.001);
        }
      }
    }
  }
});

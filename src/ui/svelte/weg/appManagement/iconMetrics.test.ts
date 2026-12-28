import test from "node:test";
import assert from "node:assert/strict";
import { iconMetrics } from "./iconMetrics.ts";

function measure(x: number, y: number, w: number, h: number, shadow = false) {
  const data = new Uint8Array(64 * 64 * 4);
  for (let j=y; j<y+h; j++) for (let i=x; i<x+w; i++) data[4*(j*64+i)+3]=255;
  if (shadow) data[3]=3;
  return iconMetrics(data,64,64);
}
test("optical centering preserves alpha and aspect ratio", () => {
  const tile = measure(0,0,64,64);
  const padded = measure(20,8,32,32);
  assert.equal(padded.scale,2*tile.scale);
  assert.equal(padded.x,-4/64);
  assert.equal(padded.y,8/64);
  assert.ok(measure(0,0,64,32).scale > tile.scale);
  assert.ok(measure(20,8,32,32,true).scale * 36/64 <= .61);
  assert.deepEqual(measure(0,0,0,0),{scale:1,x:0,y:0});
});

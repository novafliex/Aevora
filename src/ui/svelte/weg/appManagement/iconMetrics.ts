/** Work in source pixels. Alpha-weighted area distinguishes tiles from open glyphs.
 * Ignore faint shadows for optical centering, but bound the full nonzero extent. */
export function iconMetrics(rgba: ArrayLike<number>, w: number, h: number) {
  let l = w, t = h, r = 0, b = 0, mass = 0;
  let left = w, top = h, right = 0, bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = rgba[4 * (y * w + x) + 3] ?? 0;
      if (!a) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      if (a < 40) continue;
      mass += a / 255;
      l = Math.min(l, x); r = Math.max(r, x + 1);
      t = Math.min(t, y); b = Math.max(b, y + 1);
    }
  }
  if (!mass) return { scale: 1, x: 0, y: 0 };
  const extent = Math.max(r - l, b - t);
  const cx = (l + r) / 2, cy = (t + b) / 2;
  const density = mass / (extent * extent);
  const optical = Math.max(.94, Math.min(1.04, 1 + (.75 - density) * .28));
  const radius = Math.max(cx - left, right - cx, cy - top, bottom - cy);
  const side = Math.max(w, h);
  const scale = Math.min(optical / extent, .61 / radius) * side;
  return { scale, x: (w / 2 - cx) / side, y: (h / 2 - cy) / side };
}

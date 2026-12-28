import { iconMetrics } from "./iconMetrics.ts";

// Generated WebP names change on re-extraction. Keep only numbers, never bitmaps.
const cache = new Map<string, ReturnType<typeof iconMetrics>>();
export function fitDockIcon(node: HTMLElement) {
  function measure() {
    const img = node.querySelector<HTMLImageElement>(".weg-item-icon img");
    const figure = img?.closest<HTMLElement>(".weg-item-icon");
    if (!figure || !img?.naturalWidth || !img.naturalHeight) return;
    const url = img.currentSrc;
    let metrics = cache.get(url);
    if (!metrics) {
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      const h = canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      try {
        ctx.drawImage(img, 0, 0, w, h);
        metrics = iconMetrics(ctx.getImageData(0, 0, w, h).data, w, h);
      } catch {
        // Cross-origin custom icons retain their original pixels.
        figure.style.removeProperty("transform");
        return;
      }
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(url, metrics);
    }
    const { x, y, scale } = metrics;
    // Limit enlargement of small bitmaps while allowing vector icon packs.
    const lowRes = Math.max(img.naturalWidth, img.naturalHeight) <= 32;
    const factor = lowRes ? Math.min(1, scale) : scale;
    figure.style.transform = "scale(" + factor + ") translate(" + x * 100 + "%," + y * 100 + "%)";
  }
  node.addEventListener("load", measure, true);
  measure();
  return { destroy() { node.removeEventListener("load", measure, true); } };
}

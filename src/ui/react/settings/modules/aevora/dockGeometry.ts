/** Fit a representative slice without compressing the entire list into the viewport. */
export function dockGeometry(
  size: number, gap: number, padding: number, count: number, vertical: boolean,
  compact: boolean, available: number, media: number,
) {
  const inset = padding * 2;
  const width = Math.max(1, available - (media ? 16 : 0));
  const height = compact ? 44 : 106;
  const scale = Math.min(compact ? 0.35 : 0.85, height / (size + inset), width / (size + inset + media));
  const axis = vertical ? height : width - media * scale;
  const capacity = Math.floor((axis / scale - inset + gap) / (size + gap));
  const visible = Math.min(count, Math.max(1, capacity));
  return { visible, scale };
}

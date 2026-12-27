import type { Frame } from "@seelen-ui/types";

const I32_MIN = -2_147_483_648;
const I32_MAX = 2_147_483_647;

function parseInteger(raw: string | null): number | null {
  if (raw === null || !raw.trim()) return null;
  const number = Number(raw);
  return Number.isInteger(number) && number >= I32_MIN && number <= I32_MAX ? number : null;
}

function validExtent(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value > 0 && value <= I32_MAX;
}

/** A malformed or incomplete localStorage record must never prevent the
 * widget from mounting or restore a zero-sized/invalid native window. */
export function savedWidgetFrame(
  stored: readonly (string | null)[],
  current: Frame,
  autoSize: boolean,
): Frame | null {
  const x = parseInteger(stored[0] ?? null);
  const y = parseInteger(stored[1] ?? null);
  if (x === null || y === null) return null;
  const savedWidth = parseInteger(stored[2] ?? null);
  const savedHeight = parseInteger(stored[3] ?? null);
  const width = !autoSize && validExtent(savedWidth) ? savedWidth : current.width;
  const height = !autoSize && validExtent(savedHeight) ? savedHeight : current.height;
  if (!validExtent(width) || !validExtent(height) || x + width > I32_MAX || y + height > I32_MAX) return null;
  return { x, y, width, height };
}
